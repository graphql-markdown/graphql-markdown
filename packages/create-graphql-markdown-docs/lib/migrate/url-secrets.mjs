import { envReferenceName } from "./env-reference.mjs";
import { uniqueName } from "./headers.mjs";

/** scheme, authority, path, query (with `?`) and fragment of an http(s) URL. */
const HTTP_URL = /^(https?:\/\/)([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i;

const envName = (text) => text.toUpperCase().replaceAll(/[^A-Z0-9]/g, "_");
const reference = (name) => "${" + name + "}";

/**
 * Replaces the credentials (`user:password@`) and every query value of an
 * http(s) URL (`key=value` values and bare values) with environment variable
 * references, so secrets are never copied into the generated config or
 * printed. All values are replaced, since no list of parameter names tells
 * secrets apart reliably. The path is kept: a secret there cannot be told
 * apart from a route. Other entries are returned unchanged.
 * @param {string} entry
 * @param {Set<string>} used Variable names already taken; extended here.
 * @returns {{ value: string, envVars: string[] }}
 */
export function toEnvUrl(entry, used = new Set()) {
  const match = HTTP_URL.exec(entry);
  if (!match) return { value: entry, envVars: [] };
  const [, scheme, authority, pathname, query = "", fragment = ""] = match;
  const envVars = [];
  const take = (base, value) => {
    if (value === "" || envReferenceName(value) !== undefined) return value;
    const name = uniqueName(base, used);
    envVars.push(name);
    return reference(name);
  };

  let host = authority;
  const at = authority.lastIndexOf("@");
  if (at !== -1) {
    const [user, ...rest] = authority.slice(0, at).split(":");
    const password = rest.join(":");
    const parts = [take("GQLMD_URL_USER", user)];
    if (rest.length > 0) parts.push(take("GQLMD_URL_PASSWORD", password));
    host = `${parts.join(":")}@${authority.slice(at + 1)}`;
  }

  const params = query
    .slice(1)
    .split("&")
    .map((param) => {
      const eq = param.indexOf("=");
      // A bare value (`?sk_live_abc`) is often a token itself.
      if (eq === -1) return take("GQLMD_URL_TOKEN", param);
      const key = param.slice(0, eq);
      return `${key}=${take(`GQLMD_URL_${envName(key)}`, param.slice(eq + 1))}`;
    });
  const search = query === "" ? "" : `?${params.join("&")}`;
  return { value: `${scheme}${host}${pathname}${search}${fragment}`, envVars };
}

/**
 * Applies toEnvUrl to every schema entry.
 * @param {string[]} schema
 * @returns {{ schema: string[], envVars: string[] }}
 */
export function toEnvSchema(schema) {
  const used = new Set();
  const envVars = [];
  const converted = schema.map((entry) => {
    const result = toEnvUrl(entry, used);
    envVars.push(...result.envVars);
    return result.value;
  });
  return { schema: converted, envVars };
}
