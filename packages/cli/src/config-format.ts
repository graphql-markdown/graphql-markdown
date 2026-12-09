/**
 * Formatting and secret masking of the resolved configuration.
 *
 * @module config-format
 */
import type { ConfigFormat } from "@graphql-markdown/types";
import { maskUrlsInText } from "@graphql-markdown/core";

/**
 * Output formats accepted by `--format`.
 */
export const CONFIG_FORMATS = ["inspect", "json", "yaml", "mjs"] as const;

/**
 * Format used when `--format` is not set: the `console.dir` output.
 */
export const DEFAULT_CONFIG_FORMAT: ConfigFormat = "inspect";

/**
 * Number of spaces used to indent the JSON and `mjs` output.
 */
const CONFIG_INDENT = 2 as const;

/**
 * Placeholder written in place of a circular reference.
 */
const CIRCULAR_PLACEHOLDER = "[Circular]" as const;

/**
 * Name written in the placeholder of an anonymous function.
 */
const ANONYMOUS_FUNCTION_NAME = "anonymous" as const;

/**
 * Text written in place of a secret value (credentials, tokens, header values).
 */
const SECRET_MASK = "***" as const;

/**
 * Matches the names of keys whose values are secrets and must never be printed.
 */
const SECRET_KEY_PATTERN =
  /authorization|token|secret|password|passwd|api[-_]?key|cookie|credential/i;

/**
 * Matches the name of a key whose object holds HTTP headers.
 */
const HEADERS_KEY_PATTERN = /^headers$/i;

/**
 * Maps one object entry during a deep copy. Returns the copied value, or
 * `undefined` to let the walker recurse into the entry.
 */
type EntryMapper = (
  key: string,
  item: unknown,
) => { value: unknown } | undefined;

/**
 * Deep copy shared by {@link toSerializable} and {@link maskSecrets}: walks
 * arrays and plain objects, writes cycles as {@link CIRCULAR_PLACEHOLDER},
 * and lets the callers decide what happens to leaves, to object entries and to keys.
 *
 * @param value - Value to copy.
 * @param mapLeaf - Maps a non-object value.
 * @param mapEntry - Maps an object entry, or returns `undefined` to recurse.
 * @param mapKey - Maps an object key.
 * @param seen - Objects on the path from the root, to detect cycles.
 * @returns The copy.
 */
const copyDeep = (
  value: unknown,
  mapLeaf: (leaf: unknown) => unknown,
  mapEntry: EntryMapper,
  mapKey: (key: string) => string = (key) => {
    return key;
  },
  seen: WeakSet<object> = new WeakSet(),
): unknown => {
  if (typeof value !== "object" || value === null) {
    return mapLeaf(value);
  }
  if (seen.has(value)) {
    return CIRCULAR_PLACEHOLDER;
  }
  seen.add(value);
  const recurse = (item: unknown): unknown => {
    return copyDeep(item, mapLeaf, mapEntry, mapKey, seen);
  };
  const copy: unknown = Array.isArray(value)
    ? value.map(recurse)
    : Object.fromEntries(
        Object.entries(value).map(([key, item]) => {
          const mapped = mapEntry(key, item);
          return [
            mapKey(key),
            mapped === undefined ? recurse(item) : mapped.value,
          ];
        }),
      );
  seen.delete(value);
  return copy;
};

const recurseEveryEntry: EntryMapper = () => {
  return undefined;
};

/**
 * Deep copy of a value that can be serialized: functions become
 * `"[Function <name>]"` and circular references `"[Circular]"`.
 *
 * @param value - Value to copy.
 * @returns The serializable copy.
 */
const toSerializable = (value: unknown): unknown => {
  return copyDeep(
    value,
    (leaf) => {
      return typeof leaf === "function"
        ? `[Function ${leaf.name || ANONYMOUS_FUNCTION_NAME}]`
        : leaf;
    },
    recurseEveryEntry,
  );
};

/**
 * Replaces every header value of a headers object by {@link SECRET_MASK}.
 *
 * @param headers - Object holding the HTTP headers.
 * @returns A copy with the same header names and masked values.
 */
const maskHeaders = (headers: object): Record<string, string> => {
  return Object.fromEntries(
    Object.keys(headers).map((header) => {
      return [header, SECRET_MASK];
    }),
  );
};

/**
 * Masks one object entry when its key names a secret or a headers object.
 */
const maskSecretEntry: EntryMapper = (key, item) => {
  if (item === undefined || item === null || typeof item === "function") {
    return undefined;
  }
  if (SECRET_KEY_PATTERN.test(key)) {
    return { value: SECRET_MASK };
  }
  if (
    HEADERS_KEY_PATTERN.test(key) &&
    typeof item === "object" &&
    !Array.isArray(item)
  ) {
    return { value: maskHeaders(item) };
  }
  return undefined;
};

/**
 * Deep copy of a value in which secrets are masked: every string has its URL
 * credentials, query values and fragments masked, values under a key matching
 * the secret key pattern are replaced by `"***"`, and every header value under
 * a `headers` key is replaced by `"***"`. Object keys are URL-masked too.
 * Functions are kept as-is and cycles become `"[Circular]"`.
 *
 * @param value - Value to copy.
 * @returns The copy with secrets masked.
 */
export const maskSecrets = (value: unknown): unknown => {
  return copyDeep(
    value,
    (leaf) => {
      return typeof leaf === "string" ? maskUrlsInText(leaf) : leaf;
    },
    maskSecretEntry,
    maskUrlsInText,
  );
};

/**
 * Formats a configuration for printing.
 *
 * @param config - Resolved configuration.
 * @param format - Output format.
 * @returns The text to print, without trailing newline for `inspect`.
 */
export const formatConfig = async (
  config: unknown,
  format: ConfigFormat = DEFAULT_CONFIG_FORMAT,
): Promise<string> => {
  if (format === "inspect") {
    const { inspect } = await import("node:util");
    return inspect(config, { depth: null });
  }
  const snapshot = toSerializable(config);
  if (format === "yaml") {
    const { stringify } = await import("yaml");
    return stringify(snapshot).trimEnd();
  }
  const json = JSON.stringify(snapshot, null, CONFIG_INDENT);
  return format === "mjs" ? `export default ${json};` : json;
};
