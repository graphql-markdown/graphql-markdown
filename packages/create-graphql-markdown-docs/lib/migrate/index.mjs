import fs from "node:fs";
import path from "node:path";

import { DOCS_URL } from "../helpers.mjs";
import { readMagidoc } from "./magidoc.mjs";
import { readSpectaql } from "./spectaql.mjs";
import { findInvocation } from "./scripts.mjs";
import { toEnvSchema } from "./url-secrets.mjs";

const hasDep = (packageJson, name) =>
  Boolean(
    packageJson?.dependencies?.[name] ?? packageJson?.devDependencies?.[name],
  );

const hasScript = (packageJson, binary) =>
  findInvocation(packageJson, binary) !== undefined;

/** Supported tools (an npm release in the last 12 months): how to detect, read and remove them. */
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
const removeCommandOf = (source, packageManager) =>
  `${packageManager} remove ${TOOLS[source.tool].package}`;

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
  // Masked even with --schema (which replaces it), so a summary never prints it.
  const { schema, envVars } = toEnvSchema(result.schema);
  const warnings = [...(result.warnings ?? [])];
  if (envVars.length > 0 && !schemaOverride) {
    warnings.push(
      `${label} schema URL credentials and query values were replaced by environment variables; set ${envVars.join(", ")} (write non-secret values back into the URL in .graphqlrc if you prefer).`,
    );
  }
  return {
    tool,
    label,
    ...result,
    schema,
    ...(warnings.length > 0 && { warnings }),
    urlEnvVars: schemaOverride ? [] : envVars,
  };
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
    `Remove ${source.label} when you're done: ${removeCommandOf(source, packageManager)}`,
    `Migration guide: ${DOCS_URL}/docs/guides/migrate#from-${source.tool}`,
  );
  return lines.join("\n");
}
