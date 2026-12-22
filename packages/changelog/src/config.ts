/**
 * Parsing and validation of the `changelog` option.
 *
 * @packageDocumentation
 */

import type {
  ChangelogConfig,
  DiffMethodConfig,
} from "@graphql-markdown/types";
import { describeUnsupportedSettings } from "@graphql-markdown/utils";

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
  "badges",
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
 * Reads the optional boolean `badges` field of the `changelog` option.
 *
 * @param record - The `changelog` option as a plain record.
 * @returns The boolean, or `undefined` when unset.
 * @throws TypeError if the value is set but not a boolean.
 * @internal
 */
const parseChangelogBadges = (
  record: Record<string, unknown>,
): boolean | undefined => {
  const value: unknown = record.badges;
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new TypeError("Option 'changelog.badges' must be a boolean.");
  }
  return value;
};

/**
 * Parses and validates the `changelog` option.
 *
 * - The option must be an object; unknown keys throw, with a suggestion for
 *   likely typos.
 * - `source` must be `"git"` or `"snapshot"` (default `"git"`).
 * - `labels` must be `"tags"` or `"dates"` (default `"tags"`).
 * - `since` and `file` must be non-empty strings when set.
 * - `badges` must be a boolean when set (default: unset, meaning `false`).
 * - `diff` is validated by the injected `parseDiff` callback, so the caller
 *   applies its own diff method rules (module specifier checks, trust level).
 *
 * A configuration file is untrusted runtime JavaScript, so every malformed
 * field is a configuration error to report, not a value to silently ignore
 * or coerce.
 *
 * @param changelog - The `changelog` option declared in the config file.
 * @param parseDiff - Validates the raw `diff` value (also called when unset).
 * @returns The normalized changelog config with `source` and `labels`
 *   defaulted, or `undefined` when the option is not set.
 * @throws Error or TypeError if the option or any of its fields is malformed.
 */
export const parseChangelogConfig = (
  changelog: unknown,
  parseDiff: (rawDiff: unknown) => DiffMethodConfig | undefined,
): ChangelogConfig | undefined => {
  // Only an absent option selects the default: a configuration file is runtime
  // JavaScript, so a falsy non-object such as `false` or `""` is a mistake worth
  // reporting rather than a silent way to disable the changelog.
  if (changelog === null || changelog === undefined) {
    return undefined;
  }

  if (typeof changelog !== "object" || Array.isArray(changelog)) {
    throw new TypeError("Option 'changelog' must be an object.");
  }

  const record = changelog as Record<string, unknown>;
  assertSupportedChangelogKeys(record);

  const source = parseChangelogChoice(record, "source", ["git", "snapshot"]);
  const labels = parseChangelogChoice(record, "labels", ["tags", "dates"]);
  const since = parseChangelogString(record, "since");
  const file = parseChangelogString(record, "file");
  const badges = parseChangelogBadges(record);
  const diff = parseDiff(record.diff);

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
    ...(badges === undefined ? {} : { badges }),
  };
};
