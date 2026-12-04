const ENV_REFERENCE = /^\$\{[^}]+\}$/;

/**
 * Replaces header values with environment variable references so secrets are
 * never copied into the generated config.
 * @param {Record<string, string>} headers
 * @returns {{ headers: Record<string, string>, envVars: string[] }}
 */
export function toEnvHeaders(headers) {
  const result = {};
  const envVars = [];
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (ENV_REFERENCE.test(String(value))) {
      result[name] = String(value);
      continue;
    }
    const envVar = `GQLMD_HEADER_${name.toUpperCase().replaceAll(/[^A-Z0-9]/g, "_")}`;
    result[name] = "${" + envVar + "}";
    envVars.push(envVar);
  }
  return { headers: result, envVars };
}
