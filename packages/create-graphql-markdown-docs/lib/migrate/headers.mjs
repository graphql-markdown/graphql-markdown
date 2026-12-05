import { isTypeObject } from "@graphql-markdown/utils";

/** A whole-value `${VAR}` reference; anything else in a value is replaced. */
const ENV_REFERENCE = /^\$\{(\w+)\}$/;

/**
 * The variable name of a whole-value `${VAR}` reference, or undefined.
 * @param {string} value
 * @returns {string | undefined}
 */
export const envReferenceName = (value) => ENV_REFERENCE.exec(value)?.[1];

/**
 * Header values as strings; undefined unless there is a non-empty plain object.
 * @param {unknown} headers
 * @returns {Record<string, string> | undefined}
 */
export function stringHeaders(headers) {
  if (!isTypeObject(headers)) {
    return undefined;
  }
  const entries = Object.entries(headers).map(([k, v]) => [k, String(v)]);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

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
  const skipped = [];
  const pending = [];
  // Names of preserved references are reserved, so no generated name collides.
  const used = new Set();
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (!HEADER_NAME.test(name)) {
      skipped.push(name);
      continue;
    }
    const reference = envReferenceName(value);
    if (reference === undefined) pending.push(name);
    else used.add(reference);
    // Pending names get their variable below; this keeps the entry order.
    result[name] = value;
  }
  const envVars = [];
  for (const name of pending) {
    const base = `GQLMD_HEADER_${name.toUpperCase().replaceAll(/[^A-Z0-9]/g, "_")}`;
    const envVar = uniqueName(base, used);
    result[name] = "${" + envVar + "}";
    envVars.push(envVar);
  }
  return { headers: result, envVars, skipped };
}

/** `base`, or `base_2`, `base_3`… when taken; the result is added to `used`. */
function uniqueName(base, used) {
  let name = base;
  let n = 1;
  while (used.has(name)) {
    n += 1;
    name = `${base}_${n}`;
  }
  used.add(name);
  return name;
}

/** Warning for header names that were left out, or undefined. */
export function skippedHeadersWarning(label, skipped) {
  if (skipped.length === 0) return undefined;
  return `${label} request headers not imported (not valid HTTP header names): ${skipped.map((name) => JSON.stringify(name)).join(", ")}`;
}
