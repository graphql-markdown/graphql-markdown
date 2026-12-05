import { skippedHeadersWarning, toEnvHeaders } from "./headers.mjs";

/** What was left out because --schema replaces the migrated schema source. */
function replacedWarning(source) {
  const parts = [
    source.headers && "request headers",
    source.loaderOptions && "loader options",
  ].filter(Boolean);
  return parts.length > 0
    ? `${source.label} ${parts.join(" and ")} ${parts.length > 1 ? "were" : "was"} not imported: --schema replaces its schema source.`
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
