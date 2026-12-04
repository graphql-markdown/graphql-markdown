import fs from "node:fs";
import path from "node:path";

import { readGraphqlDocs } from "./graphql-docs.mjs";
import { readMagidoc } from "./magidoc.mjs";
import { hasGraphql, readRedocly, readYaml } from "./redocly.mjs";
import { readSpectaql } from "./spectaql.mjs";
import { findInvocation } from "./scripts.mjs";

const hasDep = (packageJson, name) =>
  Boolean(
    packageJson?.dependencies?.[name] ?? packageJson?.devDependencies?.[name],
  );

/** Whether a Ruby project lists the graphql-docs gem. */
function hasGraphqlDocsGem(dir) {
  const read = (name) => {
    try {
      return fs.readFileSync(path.join(dir, name), "utf8");
    } catch {
      return "";
    }
  };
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
    // The package is whichever of @redocly/realm|reunite|revel the project
    // lists (reported by the reader); without one there is nothing to remove.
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
  const name = source.package ?? tool.package;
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
  const { schemaHint, ...source } = await TOOLS[tool].read(
    projectDir,
    configPath,
    packageJson,
  );
  if (source.schema.length === 0 && !schemaOverride) {
    throw new Error(schemaHint ?? `${source.label} has no schema source.`);
  }
  return source;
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
  return lines.join("\n");
}
