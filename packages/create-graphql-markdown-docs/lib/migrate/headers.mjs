/** A whole-value `${VAR}` reference; anything else in a value is replaced. */
const ENV_REFERENCE = /^\$\{\w+\}$/;

/** RFC 9110 field-name token characters. */
const HEADER_NAME = /^[!#$%&'*+\-.^`|~\w]+$/;

/**
 * Replaces header values with environment variable references so secrets are
 * never copied into the generated config. Names that are not valid HTTP field
 * names are left out (and reported in `skipped`), so nothing from the other
 * tool's config is written verbatim except a valid name.
 * @param {Record<string, string>} headers
 * @returns {{ headers: Record<string, string>, envVars: string[], skipped: string[] }}
 */
export function toEnvHeaders(headers) {
  const result = {};
  const envVars = [];
  const skipped = [];
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (!HEADER_NAME.test(name)) {
      skipped.push(name);
      continue;
    }
    if (ENV_REFERENCE.test(String(value))) {
      result[name] = String(value);
      continue;
    }
    const envVar = `GQLMD_HEADER_${name.toUpperCase().replaceAll(/[^A-Z0-9]/g, "_")}`;
    result[name] = "${" + envVar + "}";
    envVars.push(envVar);
  }
  return { headers: result, envVars, skipped };
}

/** Warning for header names that were left out, or undefined. */
export function skippedHeadersWarning(label, skipped) {
  if (skipped.length === 0) return undefined;
  return `${label} request headers not imported (not valid HTTP header names): ${skipped.map((name) => JSON.stringify(name)).join(", ")}`;
}
