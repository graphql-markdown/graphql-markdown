import fs from "node:fs";
import path from "node:path";

import { Kind, parse, visit } from "graphql";

import { DOCS_URL } from "../helpers.mjs";
import { isGlob } from "../schema.mjs";
import { isPlainObject, readTextFile } from "./paths.mjs";

export const SETTINGS_URL = `${DOCS_URL}/docs/reference/settings`;
export const EXAMPLES_URL = `${DOCS_URL}/docs/guides/examples`;
/** The hook recipe that hides `undocumented` items and shows the directive's examples. */
const RECIPE_URL = `${DOCS_URL}/docs/customize/hooks#migrate-spectaqls-spectaql-directive`;
const MAX_BYTES = 4 * 1024 * 1024;
const DEFAULT_NAME = "spectaql";

/** The `spectaqlDirective` section SpectaQL reads from `introspection`. */
const directiveSection = (config) => {
  const section = config.introspection?.spectaqlDirective;
  return isPlainObject(section) ? section : {};
};

/** Expands the schema file entries (paths or globs) into existing files. */
function expandFiles(projectDir, patterns) {
  const files = new Set();
  for (const pattern of patterns) {
    try {
      const matches = isGlob(pattern)
        ? fs.globSync(pattern, { cwd: projectDir })
        : [pattern];
      for (const match of matches) files.add(path.resolve(projectDir, match));
    } catch {
      // unreadable pattern: skipped
    }
  }
  return [...files];
}

/** Reads the SDL files, skipping unreadable ones, up to a size cap. */
function readSources(projectDir, patterns) {
  let total = 0;
  const texts = [];
  for (const file of expandFiles(projectDir, patterns)) {
    const text = readTextFile(file, MAX_BYTES);
    if (text === undefined) continue; // unreadable or too large: skipped
    total += text.length;
    if (total > MAX_BYTES) break;
    texts.push(text);
  }
  return texts;
}

/** The `options` objects of a directive node (a list, or a single object). */
function optionObjects(node) {
  const value = node.arguments?.find(
    (arg) => arg.name.value === "options",
  )?.value;
  if (value?.kind === Kind.LIST) return value.values;
  return value ? [value] : [];
}

/** The `key`/`value` string fields of an options object. */
function optionEntry(object) {
  if (object.kind !== Kind.OBJECT) return undefined;
  const field = (name) =>
    object.fields.find((item) => item.name.value === name)?.value;
  const key = field("key");
  const value = field("value");
  if (key?.kind !== Kind.STRING || !value) return undefined;
  return { key: key.value, value: value.kind === Kind.STRING && value.value };
}

/** Counts a hidden (`undocumented`) or example option in the usage. */
function tally(usage, entry) {
  if (entry?.key === "undocumented" && /^true$/i.test(entry.value)) {
    usage.hidden += 1;
  } else if (entry?.key === "example" || entry?.key === "examples") {
    usage.examples += 1;
  }
}

/** Definitions and uses of the directive across the SDL texts. */
function collectUsage(texts, name) {
  const usage = { defined: false, used: false, hidden: 0, examples: 0 };
  for (const text of texts) {
    let document;
    try {
      document = parse(text, { noLocation: true });
    } catch {
      continue; // not valid SDL: skipped
    }
    visit(document, {
      DirectiveDefinition(node) {
        if (node.name.value === name) usage.defined = true;
      },
      Directive(node) {
        if (node.name.value !== name) return;
        usage.used = true;
        for (const object of optionObjects(node)) {
          tally(usage, optionEntry(object));
        }
      },
    });
  }
  return usage;
}

/**
 * Scans the SDL of a SpectaQL project for its injected directive.
 * @param {string} projectDir
 * @param {object} config Parsed SpectaQL YAML.
 * @param {string[]} patterns SDL file paths or globs (relative to projectDir).
 * @returns {{ loaderOptions?: object, notes: string[], warnings: string[] }}
 */
export function scanSpectaqlDirective(projectDir, config, patterns) {
  const result = { notes: [], warnings: [] };
  const section = directiveSection(config);
  if (section.enable === false) return result;
  const configured = section.directiveName;
  const name = (
    typeof configured === "string" ? configured : DEFAULT_NAME
  ).replace(/^@/, "");
  const usage = collectUsage(readSources(projectDir, patterns), name);
  if (!usage.used) return result;

  if (!usage.defined) {
    result.loaderOptions = { assumeValidSDL: true };
    result.notes.push(
      `\`@${name}\` is used in the schema but not defined (SpectaQL adds it at build time): the schema is loaded with \`assumeValidSDL\`, so the directive is ignored. This turns off schema validation; to keep it on, define the directive with the hook recipe's sidecar file and remove \`assumeValidSDL\`: ${RECIPE_URL}`,
    );
  }
  if (usage.hidden > 0) {
    result.warnings.push(
      `${usage.hidden} schema item(s) marked \`undocumented\` with @${name} will be published. To hide them, use the @${name} hook recipe: ${RECIPE_URL}`,
    );
  }
  if (usage.examples > 0) {
    result.notes.push(
      `Examples from @${name} are not shown by default. To show them, use the @${name} hook recipe: ${RECIPE_URL}`,
    );
  }
  return result;
}
