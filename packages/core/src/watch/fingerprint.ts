/**
 * Fingerprint of the configuration values that affect generated output.
 *
 * @module watch/fingerprint
 */
import { createHash } from "node:crypto";

/** Keys that never affect the generated pages. */
const IGNORED_KEYS = new Set(["telemetryContext"]);

const normalise = (value: unknown, seen: WeakSet<object>): unknown => {
  if (typeof value === "function") return "<fn>";
  if (typeof value === "symbol") return value.toString();
  if (typeof value === "bigint") return value.toString();
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "<circular>";
  seen.add(value);
  try {
    if (Array.isArray(value))
      return value.map((item) => {
        return normalise(item, seen);
      });
    if (value instanceof RegExp) return value.toString();
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => {
          return !IGNORED_KEYS.has(key);
        })
        // Code-unit order, not localeCompare: the hash must not depend on locale.
        .sort((a, b) => {
          if (a === b) return 0;
          return a < b ? -1 : 1;
        })
        .map((key) => {
          return [
            key,
            normalise((value as Record<string, unknown>)[key], seen),
          ];
        }),
    );
  } finally {
    seen.delete(value);
  }
};

/**
 * Hashes a configuration into a stable sha256 hex digest.
 *
 * Keys are sorted, functions are replaced by `"<fn>"` and `undefined` values
 * are dropped, so equal configurations always give the same digest.
 *
 * @param config - Built configuration.
 * @returns A hex sha256 digest.
 */
export const fingerprintConfig = (config: unknown): string => {
  return createHash("sha256")
    .update(String(JSON.stringify(normalise(config, new WeakSet()))))
    .digest("hex");
};
