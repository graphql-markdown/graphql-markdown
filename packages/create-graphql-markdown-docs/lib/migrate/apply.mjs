import path from "node:path";

import * as prompts from "@clack/prompts";

import { CliExit, fail } from "../helpers.mjs";
import { skippedHeadersWarning, toEnvHeaders } from "./headers.mjs";
import { parseFromFlag, readSource, runCodeWarning } from "./index.mjs";

/** Whether an explicit --schema replaces the migrated schema source. */
export const hasSchemaOverride = (args) => Boolean(args.schema?.trim());

/** What was left out because --schema replaces the migrated schema source. */
function replacedWarning(source) {
  const parts = [
    source.headers && "request headers",
    source.loaderOptions && "loader options",
  ].filter(Boolean);
  return parts.length > 0
    ? `${source.label} ${parts.join(" and ")} were not imported: --schema replaces its schema source.`
    : undefined;
}

/**
 * The loader options and headers (as env references) to import from a
 * migrated source, with the warnings to show. Nothing is imported when an
 * explicit --schema replaces the source's schema.
 * @param {object | undefined} source
 * @param {{ id: string }} loader
 * @param {{ schemaOverride?: boolean }} [options]
 * @returns {{ options?: object, headers?: Record<string, string>, envVars: string[], warnings: string[] }}
 */
export function migratedLoaderSettings(
  source,
  loader,
  { schemaOverride = false } = {},
) {
  if (!source) return { envVars: [], warnings: [] };
  if (schemaOverride) {
    const warning = replacedWarning(source);
    return { envVars: [], warnings: warning ? [warning] : [] };
  }
  const result = {
    ...(source.loaderOptions && { options: source.loaderOptions }),
    envVars: [],
    warnings: [],
  };
  if (!source.headers) return result;
  if (loader.id !== "url") {
    result.warnings.push(
      `${source.label} request headers were not imported: the schema is not loaded from a URL.`,
    );
    return result;
  }
  const converted = toEnvHeaders(source.headers);
  const skipped = skippedHeadersWarning(source.label, converted.skipped);
  if (skipped) result.warnings.push(skipped);
  return { ...result, headers: converted.headers, envVars: converted.envVars };
}

/**
 * Merges the migrated loader options and headers into ctx.loader, records the
 * env vars the headers need and logs the warnings. An explicit --schema
 * replaces the source, so nothing is imported then.
 */
export function applySourceSettings(ctx) {
  const { options, headers, envVars, warnings } = migratedLoaderSettings(
    ctx.source,
    ctx.loader,
    { schemaOverride: hasSchemaOverride(ctx.args) },
  );
  for (const warning of warnings) prompts.log.warn(warning);
  if (options || headers) {
    ctx.loader = {
      ...ctx.loader,
      options: {
        ...ctx.loader.options,
        ...options,
        ...(headers && { headers }),
      },
    };
  }
  const all = [...(ctx.source?.urlEnvVars ?? []), ...envVars];
  if (all.length > 0) ctx.envVars = all;
}

/** Warns before running a config that is code; asks first unless --yes. */
async function confirmRunsCode(tool, args) {
  const warning = runCodeWarning(tool);
  if (!warning) return;
  if (args.yes) {
    prompts.log.warn(warning);
    return;
  }
  const answer = await prompts.confirm({
    message: `${warning} Continue?`,
    initialValue: false,
  });
  if (answer !== true) {
    prompts.cancel("Setup cancelled.");
    throw new CliExit(1);
  }
}

/** Parses the --from value into { tool, configPath }, exiting on a bad value. */
export function parseFromFlagOrFail(value) {
  try {
    return parseFromFlag(value);
  } catch (error) {
    fail(error.message);
  }
}

/**
 * Reads another docs generator's config with readSource, warns before running
 * code and about what the migration changes, and exits on a read error.
 */
export async function readSourceOrFail(tool, projectDir, configPath, args) {
  await confirmRunsCode(tool, args);
  let source;
  try {
    // The config path is relative to the current folder, like --schema.
    source = await readSource(
      tool,
      projectDir,
      configPath && path.resolve(process.cwd(), configPath),
      {
        schemaOverride: hasSchemaOverride(args),
      },
    );
  } catch (error) {
    fail(error.message);
  }
  for (const text of source.warnings ?? []) prompts.log.warn(text);
  return source;
}
