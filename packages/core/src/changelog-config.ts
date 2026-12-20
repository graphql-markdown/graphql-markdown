/**
 * Parsing and validation of the `changelog` option.
 *
 * @packageDocumentation
 */

import type {
  ChangelogConfig,
  DiffMethodConfig,
  Maybe,
} from "@graphql-markdown/types";

import {
  describeInvalidValue,
  describeUnsupportedSettings,
} from "@graphql-markdown/utils";

import { resolveObjectDiffMethod } from "./config-validation.ts";

/**
 * Every supported key of the `changelog` option object.
 * @internal
 */
const CHANGELOG_OPTION_KEYS = [
  "source",
  "since",
  "labels",
  "diff",
  "file",
] as const;

/**
 * Throws when the `changelog` option declares unknown keys.
 *
 * @param record - The `changelog` option as a plain record.
 * @throws Error listing the unsupported keys, with typo suggestions.
 * @internal
 */
const assertSupportedChangelogKeys = (
  record: Record<string, unknown>,
): void => {
  const supported = new Set<string>(CHANGELOG_OPTION_KEYS);
  const unsupported = describeUnsupportedSettings(record, supported);
  if (unsupported === undefined) {
    return;
  }
  const { label, names } = unsupported;
  throw new Error(
    `Unsupported ${label} ${names} in "changelog". Supported settings: ${CHANGELOG_OPTION_KEYS.map(
      (key) => {
        return `"${key}"`;
      },
    ).join(", ")}.`,
  );
};

/**
 * Reads an enumerated `changelog` field; the first choice is the default.
 *
 * @param record - The `changelog` option as a plain record.
 * @param key - The field name.
 * @param choices - The allowed values, default first.
 * @returns The validated value, or the default when unset.
 * @throws Error if the value is not one of the choices.
 * @internal
 */
const parseChangelogChoice = (
  record: Record<string, unknown>,
  key: "labels" | "source",
  choices: readonly [string, string],
): string => {
  const raw: unknown = record[key];
  // Only `undefined` means unset; `null` is a malformed value and must be
  // rejected, not silently coerced to the default.
  const value = raw === undefined ? choices[0] : raw;
  if (value !== choices[0] && value !== choices[1]) {
    throw new Error(
      `Invalid "changelog.${key}" ${JSON.stringify(raw)}: expected "${choices[0]}" or "${choices[1]}".`,
    );
  }
  return value;
};

/**
 * Reads an optional non-empty string `changelog` field.
 *
 * @param record - The `changelog` option as a plain record.
 * @param key - The field name.
 * @returns The string, or `undefined` when unset.
 * @throws TypeError if the value is set but not a non-empty string.
 * @internal
 */
const parseChangelogString = (
  record: Record<string, unknown>,
  key: "file" | "since",
): string | undefined => {
  const value: unknown = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(
      `Option 'changelog.${key}' requires a non-empty string.`,
    );
  }
  return value;
};

/**
 * Validates the optional `changelog.diff` object form.
 *
 * @param rawDiff - The `diff` value declared in the config.
 * @param trusted - Forwarded to `getDiffMethod`.
 * @returns The validated diff config, or `undefined` when unset.
 * @throws TypeError if the value is not a `{ module, method }` object.
 * @internal
 */
const parseChangelogDiff = (
  rawDiff: unknown,
  trusted: boolean,
): DiffMethodConfig | undefined => {
  if (rawDiff === undefined) {
    return undefined;
  }
  if (
    typeof rawDiff !== "object" ||
    rawDiff === null ||
    Array.isArray(rawDiff)
  ) {
    throw new TypeError(
      `Option 'changelog.diff' must be a { module, method } object, got ${describeInvalidValue(rawDiff)}.`,
    );
  }
  // Object input never resolves to the string form of getDiffMethod.
  return resolveObjectDiffMethod(
    rawDiff as DiffMethodConfig,
    trusted,
    "changelog.diff",
  );
};

/**
 * Parses and validates the `changelog` option.
 *
 * - The option must be an object; unknown keys throw, with a suggestion for
 *   likely typos, like the top-level `assertSupportedOptions` check.
 * - `source` must be `"git"` or `"snapshot"` (default `"git"`).
 * - `labels` must be `"tags"` or `"dates"` (default `"tags"`).
 * - `since` and `file` must be non-empty strings when set.
 * - `diff` must be a valid {@link DiffMethodConfig} object form (the legacy
 *   string form is not accepted here); it is validated with the same rules
 *   as `diffMethod`, including the module specifier checks.
 *
 * A configuration file is untrusted runtime JavaScript, so every malformed
 * field is a configuration error to report, not a value to silently ignore
 * or coerce.
 *
 * @param changelog - The `changelog` option declared in the config file.
 * @param trusted - Whether the value comes from a trusted source (JS config
 *   file) rather than an untrusted data config file (`.graphqlrc.yml`);
 *   forwarded to `getDiffMethod` for the `diff` module specifier.
 * @returns The normalized changelog config with `source` and `labels`
 *   defaulted, or `undefined` when the option is not set.
 * @throws Error or TypeError if the option or any of its fields is malformed.
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getChangelogOption = (
  changelog: Maybe<ChangelogConfig>,
  trusted: boolean = false,
): Maybe<ChangelogConfig> => {
  // Only an absent option selects the default: a configuration file is runtime
  // JavaScript, so a falsy non-object such as `false` or `""` is a mistake worth
  // reporting rather than a silent way to disable the changelog.
  if (changelog === null || changelog === undefined) {
    return undefined;
  }

  if (typeof changelog !== "object" || Array.isArray(changelog)) {
    throw new TypeError("Option 'changelog' must be an object.");
  }

  const record = changelog as unknown as Record<string, unknown>;
  assertSupportedChangelogKeys(record);

  const source = parseChangelogChoice(record, "source", ["git", "snapshot"]);
  const labels = parseChangelogChoice(record, "labels", ["tags", "dates"]);
  const since = parseChangelogString(record, "since");
  const file = parseChangelogString(record, "file");
  const diff = parseChangelogDiff(record.diff, trusted);

  // `labels` only applies to the git source: leave it unset for a snapshot
  // source that did not ask for it, so the snapshot source's "ignored git-only
  // option" warning fires only for an explicit value, never for the default.
  const keepLabels = source === "git" || record.labels !== undefined;
  return {
    source: source as NonNullable<ChangelogConfig["source"]>,
    ...(keepLabels
      ? { labels: labels as NonNullable<ChangelogConfig["labels"]> }
      : {}),
    ...(since === undefined ? {} : { since }),
    ...(diff === undefined ? {} : { diff }),
    ...(file === undefined ? {} : { file }),
  };
};
