import fs from "node:fs";
import path from "node:path";

import { toProjectPath } from "./paths.mjs";
import {
  firstPositional,
  flagValues,
  isBinary,
  SEPARATORS,
  tokenize,
} from "./scripts.mjs";

// The Ruby gem is only ever read as text: nothing from the project is run.
const LABEL = "graphql-docs";
const BINARY = "graphql-docs";
const MAX_BYTES = 256 * 1024;
const DEFAULT_OUTPUT = "./output";
const VALUE_FLAGS = ["-o", "--output-dir", "-b", "--base-url"];
const OUTPUT_FLAGS = ["-o", "--output-dir"];

// A Ruby string literal without interpolation, and the join helpers that take
// literals. Interpolated strings (`#{...}`) deliberately do not match.
const LITERAL = String.raw`(?:"(?:[^"\\#]|#(?!\{))*"|'[^']*')`;
const JOINED = String.raw`(?:(?:Rails\.root\.join|File\.join)\(\s*${LITERAL}(?:\s*,\s*${LITERAL})*\s*\)(?:\.to_s)?|${LITERAL})`;
const LITERAL_G = new RegExp(LITERAL, "g");

/** The path a Ruby literal or join expression spells, or undefined. */
function rubyPath(expression) {
  const parts = expression
    ?.match(LITERAL_G)
    ?.map((literal) => literal.slice(1, -1));
  return parts?.length ? parts.join("/") : undefined;
}

/** First capture group of a pattern, parsed as a Ruby path. */
const rubyValue = (text, pattern) =>
  rubyPath(new RegExp(pattern).exec(text)?.[1]);

/** A shell/env value (optionally quoted); undefined when it is computed. */
const plainValue = (match) => {
  const value = match?.[1] ?? match?.[2] ?? match?.[3];
  return value && !/[$`]/.test(value) ? value : undefined;
};

const envValue = (text, name) =>
  plainValue(
    new RegExp(String.raw`\b${name}=(?:"([^"]*)"|'([^']*)'|([^\s"']+))`).exec(
      text,
    ),
  );

/** Index just past the quoted string starting at `start`. */
function skipString(text, start) {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length && text[i] !== quote) i += text[i] === "\\" ? 2 : 1;
  return i + 1;
}

/** Text between the parenthesis at `open` and its match (strings skipped). */
function balancedArgs(text, open) {
  let depth = 0;
  let i = open;
  while (i < text.length) {
    const char = text[i];
    if (char === '"' || char === "'") {
      i = skipString(text, i);
      continue;
    }
    if (char === "(") depth++;
    if (char === ")" && --depth === 0) return text.slice(open + 1, i);
    i++;
  }
  return text.slice(open + 1);
}

/** The argument lists of every `GraphQLDocs.build(...)` call. */
function buildArguments(text) {
  const calls = [];
  for (const match of text.matchAll(/GraphQLDocs\.build\(/g)) {
    calls.push(balancedArgs(text, match.index + match[0].length - 1));
  }
  return calls.join("\n");
}

const argumentPattern = (key) =>
  String.raw`(?:\b${key}:|:${key}\s*=>)\s*(${JOINED})`;
const assignmentPattern = (key) =>
  String.raw`\b\w*(?:options|opts|config)\[\s*(?::${key}|["']${key}["'])\s*\]\s*=\s*(${JOINED})`;

/** A build option: inside `GraphQLDocs.build(...)` or `options[:key] = ...`. */
const optionValue = (text, key) =>
  rubyValue(buildArguments(text), argumentPattern(key)) ??
  rubyValue(text, assignmentPattern(key));

/** Form 1: `filename: "x"` / `options[:filename] = "x"` (and `output_dir`). */
const fromOptions = (text) => ({
  schema: optionValue(text, "filename"),
  output: optionValue(text, "output_dir"),
});

/** Form 2: `Rake::Task["graphql-docs:generate"].invoke("x", "out", ...)`. */
function fromInvoke(text) {
  const match =
    /Rake::Task\[\s*["']graphql-docs:generate["']\s*\]\.invoke\((.*)\)/.exec(
      text,
    );
  const args = match?.[1].match(new RegExp(`${JOINED}|[^,]+`, "g")) ?? [];
  return { schema: rubyPath(args[0]), output: rubyPath(args[1]) };
}

/** Form 3: `graphql-docs:generate[x,./docs,...]`. */
function fromRakeArgs(text) {
  const args = /graphql-docs:generate\[([^\]]*)\]/
    .exec(text)?.[1]
    .split(",")
    .map((arg) => arg.trim().replace(/^(["'])(.*)\1$/, "$2"));
  return { schema: args?.[0] || undefined, output: args?.[1] || undefined };
}

/** Form 4: `GRAPHQL_SCHEMA_FILE=x` and `ENV["GRAPHQL_SCHEMA_FILE"] = "x"`. */
const fromEnv = (text) => ({
  schema:
    envValue(text, "GRAPHQL_SCHEMA_FILE") ??
    rubyValue(
      text,
      String.raw`ENV\[["']GRAPHQL_SCHEMA_FILE["']\]\s*=\s*(${JOINED})`,
    ),
  output:
    envValue(text, "GRAPHQL_OUTPUT_DIR") ??
    rubyValue(
      text,
      String.raw`ENV\[["']GRAPHQL_OUTPUT_DIR["']\]\s*=\s*(${JOINED})`,
    ),
});

/**
 * Words that may come before the command in a shell segment: an env
 * assignment, `bundle exec`, `exec`, or a lone `@` (Make's silent prefix is
 * usually glued to the command and is stripped below instead).
 */
const isPrefix = (word, previous) =>
  /^(?:@|exec|bundle|[A-Za-z_]\w*=.*)$/.test(word) ||
  (word === "exec" && previous === "bundle");

/** Splits tokens into shell segments at unquoted separators. */
function segmentsOf(words) {
  const segments = [[]];
  for (const word of words) {
    if (SEPARATORS.has(word)) segments.push([]);
    else segments.at(-1).push(word);
  }
  return segments;
}

/** Arguments of a graphql-docs call in one segment, or undefined. */
function segmentArgs(segment) {
  let i = 0;
  while (i < segment.length && isPrefix(segment[i], segment[i - 1])) i += 1;
  const command = segment[i]?.replace(/^@/, "");
  return command && isBinary(command, BINARY)
    ? segment.slice(i + 1)
    : undefined;
}

/** Arguments of the first graphql-docs call on a command line, or undefined. */
function commandArgs(line) {
  for (const segment of segmentsOf(tokenize(line))) {
    const args = segmentArgs(segment);
    if (args) return args;
  }
  return undefined;
}

/** Form 5: `graphql-docs x` on a command line. */
function fromCli(text) {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*#.*$/, "").trim();
    const args = commandArgs(line);
    const schema = firstPositional(args ?? [], VALUE_FLAGS);
    if (schema) return { schema, output: flagValues(args, OUTPUT_FLAGS)[0] };
  }
  return {};
}

/** Schema forms in priority order; the first one that matches wins. */
const FORMS = [fromOptions, fromInvoke, fromRakeArgs, fromEnv, fromCli];

/**
 * Removes comments (Ruby, rake, Makefile, shell and .env): a `#` outside
 * quotes that does not start `#{` interpolation, and `=begin`...`=end` blocks.
 * @param {string} text
 * @returns {string}
 */
export function stripComments(text) {
  let inBlock = false;
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^=begin\b/.test(line)) inBlock = true;
    if (!inBlock) lines.push(stripLineComment(line));
    if (/^=end\b/.test(line)) inBlock = false;
  }
  return lines.join("\n");
}

/** A line without its trailing comment. */
function stripLineComment(line) {
  let quote = null;
  let i = 0;
  while (i < line.length) {
    const char = line[i];
    // An escaped character inside a string is skipped with its backslash.
    let step = 1;
    if (quote) {
      if (char === "\\") step = 2;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "#" && line[i + 1] !== "{") {
      return line.slice(0, i);
    }
    i += step;
  }
  return line;
}

/** First value of a key over every form, in form order, then file order. */
function firstOf(key, texts) {
  for (const form of FORMS) {
    for (const text of texts) {
      const value = form(text)[key];
      if (value) return value;
    }
  }
  return undefined;
}

const RUBY_CLASS =
  /GraphQLDocs(?:\.build|::App\.new)\([^)]*\bschema:\s*([A-Z][\w:]*)/;

/** Notes about settings that have no direct import. */
const NOTES = [
  [/landing_pages/, "Landing pages: move them to pages of your docs site"],
  [
    /\b(?:templates|renderer|classes):/,
    "Templates and renderer: use your docs framework's theme and layouts",
  ],
  [
    /GraphQLDocs::App/,
    "The Rack app (GraphQLDocs::App) serves docs at runtime: GraphQL-Markdown builds a static site instead",
  ],
  [
    /base_url|GRAPHQL_BASE_URL/,
    "Base URL: pass --site-base when wiring the project",
  ],
];

const collectNotes = (text) =>
  NOTES.filter(([pattern]) => pattern.test(text)).map(([, note]) => note);

/** Text of a file, or undefined when missing, too large or binary. */
function readText(file) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_BYTES) return undefined;
    const text = fs.readFileSync(file, "utf8");
    return text.includes("\0") ? undefined : text;
  } catch {
    return undefined;
  }
}

const filesIn = (dir, filter) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((name) => filter(name))
        .map((name) => path.join(dir, name))
    : [];

/** Files that may call graphql-docs, or just the explicit one. */
function candidateFiles(projectDir, configPath) {
  if (configPath) return [path.resolve(projectDir, configPath)];
  return [
    path.join(projectDir, "Rakefile"),
    ...filesIn(path.join(projectDir, "lib", "tasks"), (n) =>
      n.endsWith(".rake"),
    ),
    path.join(projectDir, ".env"),
    path.join(projectDir, "Makefile"),
    ...filesIn(path.join(projectDir, "bin"), () => true),
  ];
}

/**
 * Reads the graphql-docs Ruby gem usage as text (Rakefile, rake tasks, .env,
 * Makefile, bin scripts and package.json scripts). Relative paths are relative
 * to the project, where rake and the CLI run.
 */
export async function readGraphqlDocs(projectDir, configPath, packageJson) {
  const files = candidateFiles(projectDir, configPath);
  if (configPath && !fs.existsSync(files[0])) {
    throw new Error(
      `${LABEL} file not found (${configPath}) — pass --from graphql-docs:<file that calls it>.`,
    );
  }
  const scripts = Object.values(packageJson?.scripts ?? {}).filter(
    (command) => typeof command === "string",
  );
  const texts = [...files.map(readText), ...scripts]
    .filter((text) => text !== undefined)
    .map((text) => stripComments(text));
  const toRef = (value) => toProjectPath(projectDir, projectDir, value);

  const schema = firstOf("schema", texts);
  const output = firstOf("output", texts);
  const className = RUBY_CLASS.exec(texts.join("\n"))?.[1];
  const hint = className
    ? `${LABEL} builds from the Ruby schema class ${className} — dump it to SDL first (graphql-ruby: rake graphql:schema:idl, or ${className}.to_definition) and pass --schema <file>.`
    : `${LABEL} schema not found — pass --from graphql-docs:<file that calls it> or --schema.`;

  return {
    tool: "graphql-docs",
    label: LABEL,
    schema: schema ? [toRef(schema)] : [],
    ...(!schema && { schemaHint: hint }),
    outputHint: toRef(output ?? DEFAULT_OUTPUT),
    notes: collectNotes(texts.join("\n")),
  };
}
