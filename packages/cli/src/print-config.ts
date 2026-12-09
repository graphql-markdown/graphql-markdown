/**
 * Printing of the resolved configuration, shared by `graphql-to-doc --print-config`
 * and `gqlmd config show`.
 *
 * @module print-config
 */
import type {
  CliOptions,
  ConfigFormat,
  GraphQLMarkdownCliOptions,
} from "@graphql-markdown/types";
import { buildConfig, maskUrlsInText } from "@graphql-markdown/core";
import Logger from "@graphql-markdown/logger";

import type { RunContext } from "./watch";

/**
 * Output formats accepted by `--format`.
 */
export const CONFIG_FORMATS = ["inspect", "json", "yaml", "mjs"] as const;

/**
 * Format used when `--format` is not set: the `console.dir` output.
 */
export const DEFAULT_CONFIG_FORMAT: ConfigFormat = "inspect";

/**
 * Description of the `--format` flag.
 */
export const FORMAT_FLAG_DESCRIPTION = `Output format of the printed configuration: ${CONFIG_FORMATS.join(", ")}`;

/**
 * Number of spaces used to indent the JSON and `mjs` output.
 */
export const CONFIG_INDENT = 2 as const;

/**
 * Placeholder written in place of a circular reference.
 */
export const CIRCULAR_PLACEHOLDER = "[Circular]" as const;

/**
 * Name written in the placeholder of an anonymous function.
 */
export const ANONYMOUS_FUNCTION_NAME = "anonymous" as const;

/**
 * Text written in place of a secret value (credentials, tokens, header values).
 */
export const SECRET_MASK = "***" as const;

/**
 * Matches the names of keys whose values are secrets and must never be printed.
 */
export const SECRET_KEY_PATTERN =
  /authorization|token|secret|password|passwd|api[-_]?key|cookie|credential/i;

/**
 * Matches the name of a key whose object holds HTTP headers.
 */
export const HEADERS_KEY_PATTERN = /^headers$/i;

/**
 * Error message when `--format` is set without a print flag.
 */
export const FORMAT_WITHOUT_PRINT_MESSAGE =
  "--format requires --print-config." as const;

/**
 * Parses the value of `--format`.
 *
 * @param value - Raw flag value.
 * @returns The value as a {@link ConfigFormat}.
 * @throws When the value is not one of {@link CONFIG_FORMATS}.
 */
export const parseConfigFormat = (value: string): ConfigFormat => {
  if (!(CONFIG_FORMATS as readonly string[]).includes(value)) {
    throw new Error(
      `--format expects one of ${CONFIG_FORMATS.join(", ")}, got "${value}".`,
    );
  }
  return value as ConfigFormat;
};

/**
 * Checks whether the options ask to print the configuration, through
 * `--print-config` or the deprecated `--config`.
 *
 * @param cliOptions - Options parsed from the command line.
 * @returns `true` when the configuration must be printed.
 */
export const isPrintConfig = (cliOptions?: CliOptions): boolean => {
  return cliOptions?.printConfig === true || cliOptions?.config === true;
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
 * Deep copy shared by {@link toSerializable} and {@link maskSecrets}: walks
 * arrays and plain objects, writes cycles as {@link CIRCULAR_PLACEHOLDER},
 * and lets the callers decide what happens to leaves and to object entries.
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
  mapKey: (key: string) => string = (key) => key,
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
export const toSerializable = (value: unknown): unknown => {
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
 * {@link SECRET_KEY_PATTERN} are replaced by {@link SECRET_MASK}, and every
 * header value under a `headers` key is replaced by {@link SECRET_MASK}.
 * Functions are kept as-is and cycles become {@link CIRCULAR_PLACEHOLDER}.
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

/**
 * Resolves the configuration and prints it to stdout, without generating the
 * documentation and without sending telemetry.
 *
 * @param options - Options for configuring the GraphQL Markdown CLI.
 * @param cliOptions - Command-line options (override flags and `--format`).
 * @param loggerModule - Optional logger module to use.
 * @param context - Optional internal context (telemetry trigger, entry-point defaults).
 * @returns The resolved configuration.
 */
export const printGraphQLMarkdownConfig = async (
  options: GraphQLMarkdownCliOptions,
  cliOptions?: CliOptions,
  loggerModule?: string,
  context?: RunContext,
): Promise<Awaited<ReturnType<typeof buildConfig>>> => {
  await Logger(loggerModule);
  const config = await buildConfig(options, cliOptions, options.id, {
    ...context,
    skipTelemetry: true,
  });
  const format = cliOptions?.format ?? DEFAULT_CONFIG_FORMAT;
  const masked = maskSecrets(config);
  if (format === "inspect") {
    console.dir(masked, { depth: null });
  } else {
    process.stdout.write(`${await formatConfig(masked, format)}\n`);
  }
  return config;
};
