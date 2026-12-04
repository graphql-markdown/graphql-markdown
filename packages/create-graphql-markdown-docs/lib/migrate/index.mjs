import fs from "node:fs";
import path from "node:path";

import { readDocusaurusGraphqlPlugin } from "./docusaurus-graphql-plugin.mjs";
import { readGraphdoc } from "./graphdoc.mjs";
import { hasExogenDependency, readExogen } from "./graphql-markdown-exogen.mjs";
import { readMagidoc } from "./magidoc.mjs";
import { readDociql, readSpectaql } from "./spectaql.mjs";
import { findInvocation } from "./scripts.mjs";

const hasDep = (packageJson, name) =>
  Boolean(
    packageJson?.dependencies?.[name] ?? packageJson?.devDependencies?.[name],
  );

const hasScript = (packageJson, binary) =>
  findInvocation(packageJson, binary) !== undefined;

/** Supported tools: how to detect them, read them and remove them. */
const TOOLS = {
  spectaql: {
    label: "SpectaQL",
    package: "spectaql",
    detect: (dir, pkg) => hasDep(pkg, "spectaql") || hasScript(pkg, "spectaql"),
    read: readSpectaql,
  },
  dociql: {
    label: "DociQL",
    package: "dociql",
    detect: (dir, pkg) => hasDep(pkg, "dociql") || hasScript(pkg, "dociql"),
    read: readDociql,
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
  graphdoc: {
    label: "graphdoc",
    package: "@2fd/graphdoc",
    detect: (dir, pkg) =>
      hasDep(pkg, "@2fd/graphdoc") ||
      Boolean(pkg?.graphdoc) ||
      hasScript(pkg, "graphdoc"),
    read: readGraphdoc,
  },
  "docusaurus-graphql-plugin": {
    label: "docusaurus-graphql-plugin",
    package: "docusaurus-graphql-plugin",
    detect: (dir, pkg) => hasDep(pkg, "docusaurus-graphql-plugin"),
    read: readDocusaurusGraphqlPlugin,
  },
  "graphql-markdown-exogen": {
    label: "graphql-markdown (single-file)",
    package: "graphql-markdown",
    detect: (dir, pkg) => hasExogenDependency(pkg),
    read: readExogen,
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

/** Package to remove once the migration is done. */
export const packageOf = (tool) => TOOLS[tool].package;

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
 */
export async function readSource(tool, projectDir, configPath) {
  const pkgPath = path.join(projectDir, "package.json");
  const packageJson = fs.existsSync(pkgPath)
    ? JSON.parse(fs.readFileSync(pkgPath, "utf8"))
    : null;
  return TOOLS[tool].read(projectDir, configPath, packageJson);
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
  lines.push(
    `Remove ${source.label} when you're done: ${packageManager} remove ${packageOf(source.tool)}`,
  );
  return lines.join("\n");
}
