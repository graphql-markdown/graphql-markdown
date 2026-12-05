import fs from "node:fs";
import path from "node:path";

import { parse } from "yaml";

import { toProjectPath } from "./paths.mjs";
import { scanSpectaqlDirective } from "./spectaql-directive.mjs";
import {
  findInvocation,
  firstPositional,
  flagValues,
  variadicValues,
} from "./scripts.mjs";

const EXAMPLES_NOTE =
  "Examples: see https://graphql-markdown.dev/docs/guides/examples";
const SETTINGS_URL = "https://graphql-markdown.dev/docs/reference/settings";

const asList = (value) => {
  if (value === undefined || value === null) return [];
  return (Array.isArray(value) ? value : [value]).filter(
    (item) => typeof item === "string" && item !== "",
  );
};

const stringHeaders = (headers) =>
  headers && typeof headers === "object" && !Array.isArray(headers)
    ? Object.fromEntries(
        Object.entries(headers).map(([k, v]) => [k, String(v)]),
      )
    : undefined;

/** Parses the JSON headers of SpectaQL's -H/--headers; undefined when absent or invalid. */
function jsonHeaders(args) {
  const value = flagValues(args, ["-H", "--headers"]).at(-1);
  if (value === undefined) return undefined;
  try {
    return stringHeaders(JSON.parse(value));
  } catch {
    return undefined;
  }
}

/** CLI flags that override the YAML introspection section. */
const overrides = (args) => ({
  schemaFile: variadicValues(args, ["--schema-file"]),
  introspectionFile: flagValues(args, ["--introspection-file"]),
  url: flagValues(args, ["--introspection-url"]),
  headers: jsonHeaders(args),
});

const BINARY = "spectaql";
const LABEL = "SpectaQL";
const NAMES = ["spectaql.yml", "spectaql.yaml", "config.yml"];
const CONFIG_FLAGS = ["-c", "--config"];
/** Flags of the spectaql CLI that consume the next word. */
const VALUE_FLAGS = [
  "-c",
  "--config",
  "-t",
  "--target-dir",
  "-f",
  "--target-file",
  "-T",
  "--theme-dir",
  "--logo-file",
  "--favicon-file",
  "--introspection-url",
  "--introspection-file",
  "--introspection-metadata-file",
  "--dynamic-examples-processing-module",
  "-H",
  "--headers",
  "-p",
  "--port",
  "-P",
  "--port-live",
  "-a",
  "--app-dir",
  "-g",
  "--grunt-config-file",
];
const VARIADIC_FLAGS = ["--schema-file"];

const readText = (file) => fs.readFileSync(file, "utf8");

/** Finds the config file: explicit, from a package.json script, or by name. */
function findConfig(projectDir, configPath, args) {
  if (configPath) return path.resolve(projectDir, configPath);
  const fromScript =
    flagValues(args, CONFIG_FLAGS)[0] ??
    firstPositional(args, VALUE_FLAGS, VARIADIC_FLAGS);
  if (fromScript) return path.resolve(projectDir, fromScript);
  return NAMES.map((name) => path.join(projectDir, name)).find(
    (file) => fs.existsSync(file) && /^introspection\s*:/m.test(readText(file)),
  );
}

/** The config file to read; throws when it is missing. */
function requireConfig(projectDir, configPath, args) {
  const file = findConfig(projectDir, configPath, args);
  if (file && fs.existsSync(file)) return file;
  const tried = configPath ? `: ${path.resolve(projectDir, configPath)}` : "";
  throw new Error(
    `${LABEL} config not found${tried} — pass --from spectaql:<config path>.`,
  );
}

/** Notes about settings that have no direct import. */
function collectNotes(config, text) {
  return [
    [
      /@spectaql|metadataFile|dynamicExamplesProcessingModule/.test(text),
      EXAMPLES_NOTE,
    ],
    [
      /DocumentedDefault|hideUnusedTypes/.test(text),
      `Hide undocumented types: use onlyDocDirective / skipDocDirective (${SETTINGS_URL})`,
    ],
    [
      Boolean(config.info?.description) || /x-introItems/.test(text),
      "Intro content: move it to a page of your docs site",
    ],
    [
      Boolean(config.servers),
      "servers have no equivalent: document endpoints on a page",
    ],
    [
      Object.keys(config.spectaql ?? {}).some((key) => {
        return /logo|favicon|themeDir/i.test(key);
      }),
      "Branding: use your docs framework's theme settings",
    ],
  ]
    .filter(([applies]) => applies)
    .map(([, note]) => note);
}

/**
 * The schema source of an introspection section: the tools treat schemaFile,
 * introspectionFile and url as alternatives, so only the first kind found is
 * used. Command-line flags override the YAML values.
 */
function pickSchema(section, cli, toRef) {
  const choose = (key) =>
    asList(cli[key]).length > 0 ? cli[key] : section[key];
  const schemaFile = asList(choose("schemaFile"));
  if (schemaFile.length > 0) return schemaFile.map((value) => toRef(value));
  const introspectionFile = asList(choose("introspectionFile"));
  if (introspectionFile.length > 0) {
    return introspectionFile.map((value) => toRef(value));
  }
  return asList(choose("url"));
}

/**
 * Reads a SpectaQL YAML config. Relative paths are relative to the folder the
 * tool runs from (the project), not to the config file.
 */
export async function readSpectaql(projectDir, configPath, packageJson) {
  const args = findInvocation(packageJson, BINARY) ?? [];
  const file = requireConfig(projectDir, configPath, args);
  const rel = path.relative(projectDir, file) || file;
  const text = readText(file);
  const config = parse(text) ?? {};
  const toRef = (value) => toProjectPath(projectDir, projectDir, value);

  const introspection = config.introspection;
  const section =
    typeof introspection === "string"
      ? { url: introspection }
      : (introspection ?? {});
  const cli = overrides(args);
  const schema = pickSchema(section, cli, toRef);
  const headers = cli.headers ?? stringHeaders(section.headers);
  const sdl = [cli.schemaFile, section.schemaFile]
    .map(asList)
    .find((list) => list.length > 0);
  const scan = sdl
    ? scanSpectaqlDirective(projectDir, config, sdl)
    : { notes: [], warnings: [] };

  return {
    tool: "spectaql",
    label: LABEL,
    schema,
    ...(schema.length === 0 && {
      schemaHint: `${LABEL} config ${rel} has no schema source (introspection.schemaFile, introspectionFile or url) — pass --schema.`,
    }),
    ...(headers && Object.keys(headers).length > 0 && { headers }),
    ...(typeof config.info?.title === "string" && { title: config.info.title }),
    outputHint: toRef(config.spectaql?.targetDir ?? "public"),
    ...(scan.loaderOptions && { loaderOptions: scan.loaderOptions }),
    ...(scan.warnings.length > 0 && { warnings: scan.warnings }),
    notes: [...collectNotes(config, text), ...scan.notes],
  };
}
