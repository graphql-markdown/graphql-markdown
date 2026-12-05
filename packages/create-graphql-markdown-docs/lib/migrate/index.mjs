import fs from "node:fs";
import path from "node:path";

import { DOCS_URL } from "../helpers.mjs";
import { readGraphqlDocs } from "./graphql-docs.mjs";
import { readMagidoc } from "./magidoc.mjs";
import { hasGraphql, readRedocly, readYaml } from "./redocly.mjs";
import { readTextFile } from "./paths.mjs";
import { readSpectaql } from "./spectaql.mjs";
import { findInvocation } from "./scripts.mjs";

const MAX_MANIFEST_BYTES = 1024 * 1024;

const hasDep = (packageJson, name) =>
  Boolean(
    packageJson?.dependencies?.[name] ?? packageJson?.devDependencies?.[name],
  );

/** Whether a Ruby project lists the graphql-docs gem. */
function hasGraphqlDocsGem(dir) {
  const read = (name) =>
    readTextFile(path.join(dir, name), MAX_MANIFEST_BYTES) ?? "";
  // Line by line on trimmed lines: anchored patterns, no backtracking.
  const lines = (file) =>
    read(file)
      .split("\n")
      .map((line) => line.trim());
  return (
    lines("Gemfile").some((line) =>
      /^gem[ (]+["']graphql-docs["']/.test(line),
    ) || lines("Gemfile.lock").some((line) => line.startsWith("graphql-docs ("))
  );
}

const hasScript = (packageJson, binary) =>
  findInvocation(packageJson, binary) !== undefined;

// Only tools with an npm release in the last 12 months are supported.
/** Supported tools: how to detect them, read them and remove them. */
const TOOLS = {
  spectaql: {
    label: "SpectaQL",
    package: "spectaql",
    detect: (dir, pkg) => hasDep(pkg, "spectaql") || hasScript(pkg, "spectaql"),
    read: readSpectaql,
  },
  magidoc: {
    label: "Magidoc",
    package: "@magidoc/cli",
    // magidoc.mjs is code: it is only imported on an explicit --from magidoc.
    runsCode: true,
    detect: (dir, pkg) =>
      hasDep(pkg, "@magidoc/cli") ||
      fs.existsSync(path.join(dir, "magidoc.mjs")),
    read: readMagidoc,
  },
  "graphql-docs": {
    label: "graphql-docs",
    package: "graphql-docs",
    // A Ruby gem: removed with bundler, not a JavaScript package manager.
    removeCommand: "bundle remove graphql-docs",
    detect: (dir) => hasGraphqlDocsGem(dir),
    read: readGraphqlDocs,
  },
  redocly: {
    label: "Redocly",
    // No package or removeCommand: Redocly usually hosts other docs too, so
    // no removal is suggested.
    detect: (dir) => hasGraphql(readYaml(path.join(dir, "redocly.yaml"))),
    read: readRedocly,
  },
};

/** Tool ids accepted by --from. */
export const TOOL_IDS = Object.keys(TOOLS);

/** Display name of a tool. */
export const sourceLabel = (tool) => TOOLS[tool].label;

/**
 * Warning shown before reading a tool whose config is code that gets run, or
 * undefined. Such tools are never offered from detection, only via --from.
 */
export const runCodeWarning = (tool) =>
  TOOLS[tool].runsCode
    ? `Reading the ${TOOLS[tool].label} config runs it as code — only continue if you trust this project.`
    : undefined;

/** Command that removes the old tool once the migration is done. */
const removeCommandOf = (source, packageManager) => {
  const tool = TOOLS[source.tool];
  if (tool.removeCommand) return tool.removeCommand;
  const name = tool.package;
  return name ? `${packageManager} remove ${name}` : undefined;
};

/**
 * Parses `--from <tool>[:<config path>]`.
 * @param {string} value
 * @returns {{ tool: string, configPath?: string }}
 */
export function parseFromFlag(value) {
  const colon = value.indexOf(":");
  const tool = colon === -1 ? value : value.slice(0, colon);
  const configPath = colon === -1 ? undefined : value.slice(colon + 1);
  if (!Object.hasOwn(TOOLS, tool)) {
    throw new Error(
      `Invalid --from "${value}" — expected one of: ${TOOL_IDS.join(", ")}.`,
    );
  }
  return configPath ? { tool, configPath } : { tool };
}

/**
 * Ids of the tools whose traces are found in a project.
 * @param {string} projectDir
 * @param {object | null} packageJson
 * @returns {string[]}
 */
export function detectSources(projectDir, packageJson) {
  return TOOL_IDS.filter((id) => TOOLS[id].detect(projectDir, packageJson));
}

/**
 * Reads another tool's configuration; throws a descriptive Error when it is
 * missing or has no usable schema source.
 * @param {string} tool
 * @param {string} projectDir
 * @param {string} [configPath]
 * @param {{ schemaOverride?: boolean }} [options] With an explicit --schema, a
 *   config without a schema source is fine.
 */
export async function readSource(
  tool,
  projectDir,
  configPath,
  { schemaOverride = false } = {},
) {
  const pkgPath = path.join(projectDir, "package.json");
  const packageJson = fs.existsSync(pkgPath)
    ? JSON.parse(fs.readFileSync(pkgPath, "utf8"))
    : null;
  const { label } = TOOLS[tool];
  const { schemaHint, ...result } = await TOOLS[tool].read(
    projectDir,
    configPath,
    packageJson,
  );
  if (result.schema.length === 0 && !schemaOverride) {
    throw new Error(schemaHint);
  }
  return { tool, label, ...result };
}

/**
 * Closing-summary lines for a migration.
 * @param {{ tool: string, label: string, notes: string[] }} source
 * @param {string[]} envVars
 * @param {string} packageManager
 * @returns {string}
 */
export function formatMigration(source, envVars, packageManager) {
  const lines = [`Migrated from ${source.label}`];
  for (const note of source.notes) lines.push(`  - ${note}`);
  if (envVars.length > 0) {
    lines.push(`Set these environment variables: ${envVars.join(", ")}`);
  }
  const remove = removeCommandOf(source, packageManager);
  if (remove) {
    lines.push(`Remove ${source.label} when you're done: ${remove}`);
  }
  lines.push(
    `Migration guide: ${DOCS_URL}/docs/guides/migrate#from-${source.tool}`,
  );
  return lines.join("\n");
}
