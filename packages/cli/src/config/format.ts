/**
 * Formatting and secret masking of the resolved configuration.
 *
 * @module config-format
 */
import type { ConfigFormat } from "@graphql-markdown/types";
import { maskPointer, maskUrlsInText } from "@graphql-markdown/core";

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
 * `key` only matches as a whole name, so `keyword` or `monkey` stay visible.
 */
const SECRET_KEY_PATTERN =
  /auth|token|secret|password|passwd|api[-_]?key|cookie|credential|bearer|private[-_]?key|passphrase|jwt|^key$/i;

/**
 * Marker of a URL-shaped object key (a schema pointer): such keys are masked by
 * the key mapper. Their object values (schema options) are walked so that only
 * the secrets inside are masked; any other value is masked as a whole.
 */
const URL_KEY_MARKER = "://" as const;

/**
 * Matches the name of a key whose object holds HTTP headers.
 */
const HEADERS_KEY_PATTERN = /^headers$/i;

/**
 * Builds the placeholder written in place of a binary value (Buffer, typed array).
 *
 * @param name - Constructor name of the value.
 * @param byteLength - Size of the value in bytes.
 * @returns The placeholder text.
 */
const binaryPlaceholder = (name: string, byteLength: number): string => {
  return `[${name} ${byteLength} bytes]`;
};

/**
 * Builds the placeholder written in place of a symbol.
 *
 * @param symbol - The symbol.
 * @returns The placeholder text.
 */
const symbolPlaceholder = (symbol: symbol): string => {
  return `[Symbol ${symbol.description ?? ANONYMOUS_FUNCTION_NAME}]`;
};

/**
 * Maps one object entry during a deep copy. Returns the copied value, or
 * `undefined` to let the walker recurse into the entry.
 */
type EntryMapper = (
  key: string,
  item: unknown,
) => { value: unknown } | undefined;

/**
 * Strategy of a deep copy.
 */
interface CopyStrategy {
  /** Maps a non-object value. */
  mapLeaf: (leaf: unknown) => unknown;
  /** Maps an object entry, or returns `undefined` to recurse. */
  mapEntry: EntryMapper;
  /** Maps an object key. */
  mapKey: (key: string) => string;
  /**
   * Replaces an object before it is walked: returns a non-object to stop,
   * or another object to walk instead.
   */
  normalize: (value: object) => unknown;
  /** Keeps the prototype of the copied objects (class name in `inspect`). */
  keepPrototype: boolean;
}

/**
 * Deep copy shared by {@link toSerializable} and {@link maskSecrets}: walks
 * arrays and objects, writes cycles as {@link CIRCULAR_PLACEHOLDER}, and lets the
 * strategy decide what happens to leaves, to object entries and to keys.
 *
 * @param value - Value to copy.
 * @param strategy - How to map leaves, entries, keys and special objects.
 * @param seen - Objects on the path from the root, to detect cycles.
 * @returns The copy.
 */
const copyDeep = (
  value: unknown,
  strategy: CopyStrategy,
  seen: WeakSet<object> = new WeakSet(),
): unknown => {
  if (typeof value !== "object" || value === null) {
    return strategy.mapLeaf(value);
  }
  const normalized = strategy.normalize(value);
  if (typeof normalized !== "object" || normalized === null) {
    return normalized;
  }
  if (seen.has(value)) {
    return CIRCULAR_PLACEHOLDER;
  }
  seen.add(value);
  const recurse = (item: unknown): unknown => {
    return copyDeep(item, strategy, seen);
  };
  let copy: unknown;
  if (Array.isArray(normalized)) {
    copy = normalized.map(recurse);
  } else {
    const entries = Object.entries(normalized).map(([key, item]) => {
      const mapped = strategy.mapEntry(key, item);
      return [
        strategy.mapKey(key),
        mapped === undefined ? recurse(item) : mapped.value,
      ];
    });
    copy = strategy.keepPrototype
      ? Object.assign(
          Object.create(Object.getPrototypeOf(normalized) as object | null),
          Object.fromEntries(entries),
        )
      : Object.fromEntries(entries);
  }
  seen.delete(value);
  return copy;
};

const recurseEveryEntry: EntryMapper = () => {
  return undefined;
};

/**
 * Deep copy of a value that can be serialized: functions become
 * `"[Function <name>]"`, symbols `"[Symbol <description>]"` and circular
 * references `"[Circular]"`. Class instances are written as their fields.
 *
 * @param value - Value to copy.
 * @returns The serializable copy.
 */
const toSerializable = (value: unknown): unknown => {
  return copyDeep(value, {
    mapLeaf: (leaf) => {
      if (typeof leaf === "function") {
        return `[Function ${leaf.name || ANONYMOUS_FUNCTION_NAME}]`;
      }
      return typeof leaf === "symbol" ? symbolPlaceholder(leaf) : leaf;
    },
    mapEntry: recurseEveryEntry,
    mapKey: (key) => {
      return key;
    },
    normalize: (object) => {
      return object;
    },
    keepPrototype: false,
  });
};

/**
 * Separator between the name and the value of a header written as one
 * `"Name: value"` string.
 */
const HEADER_LINE_SEPARATOR = ":";

/**
 * Masks the value of a header written as one `"Name: value"` string; a string
 * without separator is masked as a whole.
 *
 * @param header - Header line.
 * @returns The header line with its value masked.
 */
const maskHeaderLine = (header: string): string => {
  const separator = header.indexOf(HEADER_LINE_SEPARATOR);
  return separator === -1
    ? SECRET_MASK
    : `${header.slice(0, separator)}${HEADER_LINE_SEPARATOR} ${SECRET_MASK}`;
};

/**
 * Replaces every header value of a headers object or of a header list by
 * {@link SECRET_MASK}. A list may hold `[name, value]` tuples, headers objects
 * or `"Name: value"` strings; any other element is masked as a whole, so
 * nothing is printed as-is.
 *
 * @param headers - Object or list holding the HTTP headers.
 * @returns A copy with the same header names and masked values.
 */
const maskHeaders = (headers: object): unknown => {
  if (!Array.isArray(headers)) {
    return Object.fromEntries(
      Object.keys(headers).map((header) => {
        return [header, SECRET_MASK];
      }),
    );
  }
  return headers.map((header: unknown) => {
    if (Array.isArray(header)) {
      return [header[0], SECRET_MASK];
    }
    if (typeof header === "object" && header !== null) {
      return maskHeaders(header);
    }
    return typeof header === "string" ? maskHeaderLine(header) : SECRET_MASK;
  });
};

/**
 * Masks the URLs of a string. A string that starts as a URL is first masked as a
 * whole, as it may hold raw spaces; the URLs left inside it are masked next.
 *
 * @param text - String that may hold URLs with credentials.
 * @returns The string with each URL masked.
 */
const maskString = (text: string): string => {
  return maskUrlsInText(maskPointer(text));
};

/**
 * Masks one object entry when its key names a secret or a headers object.
 */
const maskSecretEntry: EntryMapper = (key, item) => {
  if (item === undefined || item === null || typeof item === "function") {
    return undefined;
  }
  if (key.includes(URL_KEY_MARKER)) {
    return typeof item === "object" ? undefined : { value: SECRET_MASK };
  }
  if (SECRET_KEY_PATTERN.test(key)) {
    return { value: SECRET_MASK };
  }
  if (HEADERS_KEY_PATTERN.test(key) && typeof item === "object") {
    return { value: maskHeaders(item) };
  }
  return undefined;
};

/**
 * Converts the objects that are not walked field by field: URL becomes its
 * masked href, Date its ISO string, Map a plain object of its entries, and
 * Buffer or typed arrays a size placeholder.
 *
 * @param value - Object about to be walked.
 * @returns The replacement, or the object itself.
 */
const normalizeForMasking = (value: object): unknown => {
  if (value instanceof URL) {
    return maskString(value.href);
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();
  }
  if (value instanceof Map) {
    return Object.fromEntries(
      Array.from(value.entries(), ([key, item]) => {
        return [String(key), item];
      }),
    );
  }
  if (ArrayBuffer.isView(value)) {
    return binaryPlaceholder(value.constructor.name, value.byteLength);
  }
  return value;
};

/**
 * Deep copy of a value in which secrets are masked: every string has its URL
 * credentials, query values and fragments masked (a string that starts as a URL
 * is read as one URL, raw spaces included), values under a key matching the
 * secret key pattern are replaced by `"***"`, and every header value under a
 * `headers` key is replaced by `"***"`. Object keys and URL objects are masked
 * like strings.
 * Functions are kept as-is, cycles become `"[Circular]"`, class instances keep
 * their prototype, and URL, Date, Map and binary values are converted.
 *
 * @param value - Value to copy.
 * @returns The copy with secrets masked.
 */
export const maskSecrets = (value: unknown): unknown => {
  return copyDeep(value, {
    mapLeaf: (leaf) => {
      return typeof leaf === "string" ? maskString(leaf) : leaf;
    },
    mapEntry: maskSecretEntry,
    mapKey: maskString,
    normalize: normalizeForMasking,
    keepPrototype: true,
  });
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
