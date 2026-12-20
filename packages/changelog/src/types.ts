/**
 * Shared types and helpers for the `@graphql-markdown/changelog` package.
 *
 * @module
 */

import type { DiffModule, SchemaChange } from "@graphql-markdown/types";

/**
 * One changelog entry: the changes introduced by a single schema revision.
 *
 * Entries are returned newest first by {@link generateChangelog} and rendered
 * newest first by `renderChangelog`.
 */
export interface ChangelogEntry {
  /** Revision identifier: the commit sha (git source) or the snapshot file id. */
  ref: string;
  /** Revision date, as a strict ISO 8601 string. */
  date: string;
  /** Display label: the git tag pointing at the commit, or the commit date. */
  label?: string;
  /** Changes introduced by this revision, in the structural format. */
  changes: SchemaChange[];
}

/**
 * The `compareSchemas` function signature of the pluggable diff module
 * contract, extracted for internal use.
 */
export type CompareSchemasFn = NonNullable<DiffModule["compareSchemas"]>;

/**
 * Runtime options for {@link generateChangelog}, separate from the user
 * configuration ({@link ChangelogConfig} from `@graphql-markdown/types`).
 */
export interface ChangelogRuntimeOptions {
  /**
   * Directory git commands run from (the project root). Defaults to
   * `process.cwd()`. The repository root is resolved from it with
   * `git rev-parse --show-toplevel`, so a subdirectory works too.
   */
  cwd?: string;
  /**
   * Maximum number of committed history entries, defaulting to
   * `MAX_CHANGELOG_ENTRIES`. Primarily a testing seam; production callers
   * should rely on the constant.
   */
  maxEntries?: number;
  /**
   * Whether `tmpDir` is the default cache folder chosen by core. When true,
   * the changelog cache directory is validated with the diff package's
   * `ensureSafeDir` before being read or written (cache poisoning
   * protection). Defaults to `false`.
   */
  isDefaultTmpDir?: boolean;
  /**
   * Whether the configuration comes from a trusted source (a JS config file)
   * rather than an untrusted data file (e.g. `.graphqlrc.yml`). Untrusted
   * configurations get a strict `changelog.file`: it must resolve inside the
   * project directory (no absolute paths outside it, no `..` traversal).
   * Defaults to `false` (strict).
   */
  trusted?: boolean;
}

/**
 * The on-disk shape of one snapshot entry file
 * (`<iso-date>-<hash>.json` in the snapshot directory).
 */
export interface SnapshotEntryFile {
  /** Entry date, as a strict ISO 8601 string. */
  date: string;
  /** Changes introduced by this schema version. */
  changes: SchemaChange[];
  /** Full SDL of this schema version (the baseline for the next update). */
  sdl: string;
}

/**
 * A commit touching the schema files, as listed by `git log`.
 */
export interface GitCommit {
  /** Full commit sha. */
  sha: string;
  /** Commit date (`%cI`), as a strict ISO 8601 string. */
  date: string;
}

/**
 * The resolved context shared by the git source helpers.
 */
export interface GitContext {
  /** Absolute path of the repository root. */
  repoRoot: string;
  /** Schema paths, relative to the repository root, posix separators. */
  schemaPaths: string[];
  /** Resolved `since` commit sha, when configured. */
  sinceSha: string | undefined;
  /** Entry label mode. */
  labels: "dates" | "tags";
  /** Maximum number of committed history entries. */
  maxEntries: number;
  /** Scratch directory for the per-revision schema extractions (per run). */
  workDir: string;
  /** Function comparing two schemas, from the configured diff module. */
  compare: CompareSchemasFn;
  /** Options forwarded to `compare`. */
  compareOptions: Record<string, unknown> | undefined;
}

/**
 * Length of the date part (`YYYY-MM-DD`) of an ISO 8601 date string.
 */
const DATE_ONLY_LENGTH: number = 10;

/**
 * Extracts the date part (`YYYY-MM-DD`) of a strict ISO 8601 date string,
 * for display labels.
 *
 * @param date - The strict ISO 8601 date
 * @returns The date part
 */
export const dateOnly = (date: string): string => {
  return date.slice(0, DATE_ONLY_LENGTH);
};

/**
 * Compares two entry date strings for "newest first" ordering, by parsed
 * timestamp rather than string comparison. Entry dates come in mixed ISO
 * 8601 formats — commit dates with a local UTC offset (`%cI`, e.g.
 * `+02:00`), UTC timestamps (`Z`), or date-only values — and lexicographic
 * comparison misorders them across time zones. Unparseable dates sort after
 * any valid date.
 *
 * @param aDate - The first entry date
 * @param bDate - The second entry date
 * @returns A negative number when `aDate` is newer, a positive number when
 *   `bDate` is newer, and `0` for equal instants (or two invalid dates), so
 *   callers can break ties stably (e.g. on the original index)
 */
export const compareEntryDates = (aDate: string, bDate: string): number => {
  const aTime = Date.parse(aDate);
  const bTime = Date.parse(bDate);
  const aValid = !Number.isNaN(aTime);
  const bValid = !Number.isNaN(bTime);
  if (aValid && bValid) {
    // Newest first.
    return bTime - aTime;
  }
  if (aValid !== bValid) {
    // Invalid dates sort to the end.
    return aValid ? -1 : 1;
  }
  return 0;
};

/**
 * Code-unit (UTF-16) string comparison, deterministic across machines.
 * Unlike `localeCompare`, the result does not depend on ICU collation, so
 * machine-generated strings (fixed-width ISO dates, hashes, file names)
 * always sort in the same order everywhere. Use this instead of
 * `localeCompare` for such strings.
 *
 * @param a - The first string
 * @param b - The second string
 * @returns A negative number when `a < b`, a positive number when `a > b`,
 *   and `0` when they are equal
 */
export const compareCodeUnits = (a: string, b: string): number => {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
};

/**
 * Checks whether a relative path escapes upwards out of its base directory:
 * it is exactly `..` or starts with a `..` path segment (`../` on POSIX,
 * `..\` on Windows). A name that merely starts with two dots (e.g. a
 * directory named `..config`) is *not* an escape and stays inside.
 *
 * @param rel - The relative path to check
 * @returns `true` when the path escapes upwards
 */
export const isUpwardRelative = (rel: string): boolean => {
  return rel === ".." || rel.startsWith("../") || rel.startsWith("..\\");
};

/**
 * A date accepted for a changelog entry: `YYYY-MM-DD` or a strict ISO 8601
 * date-time (`YYYY-MM-DDTHH:mm:ss(.fff)?(Z|±HH:mm)?`). Anything else
 * (free text, newlines, control characters) is rejected so a hostile date
 * cannot inject content into rendered headings or file names.
 *
 * Validated as prefix + suffix + Date.parse instead of one big regex, so
 * each pattern's cyclomatic complexity stays well under the analyzer limit
 * (S5843) and none can backtrack super-linearly (S8786).
 */
const ENTRY_DATE_PREFIX: RegExp =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?)?/;
const ENTRY_DATE_SUFFIX: RegExp = /^(?:Z|[+-]\d{2}:?\d{2})?$/;

/**
 * Checks whether a date string is a valid entry date (`YYYY-MM-DD` or ISO
 * 8601).
 *
 * @param date - The date string to check
 * @returns `true` when the date has an accepted format
 */
export const isValidEntryDate = (date: string): boolean => {
  const prefixMatch = ENTRY_DATE_PREFIX.exec(date);
  if (prefixMatch === null) {
    return false;
  }
  // The remainder after the date/time prefix must be a valid timezone
  // suffix (empty, Z, or ±HH:mm / ±HHMM).
  const suffix = date.slice(prefixMatch[0].length);
  if (!ENTRY_DATE_SUFFIX.test(suffix)) {
    return false;
  }
  // Date.parse rejects impossible dates (month 13, hour 25, bad offsets)
  // that the shape regexes alone would accept.
  return !Number.isNaN(Date.parse(date));
};

/** Char code below which characters are C0 controls (U+0000–U+001F). */
const C0_CONTROL_CHAR_CODE_BOUND: number = 0x20;
/** Char code of the DEL control character (U+007F). */
const DEL_CHAR_CODE: number = 0x7f;

/**
 * Strips control characters (including newlines) from a display label and
 * collapses the whitespace, so a hostile label cannot inject MDX heading
 * structure or break out of its line. MDX escaping itself is applied by the
 * renderer on top of this.
 *
 * @param label - The raw label
 * @returns The sanitized, single-line label
 */
export const sanitizeLabel = (label: string): string => {
  let stripped = "";
  for (let index = 0; index < label.length; index++) {
    const code = label.codePointAt(index) ?? 0;
    stripped +=
      code < C0_CONTROL_CHAR_CODE_BOUND || code === DEL_CHAR_CODE
        ? " "
        : label.charAt(index);
  }
  return stripped.replace(/\s+/g, " ").trim();
};

/**
 * Type guard for a structural {@link SchemaChange}. Stored data (snapshot
 * files, cache files) is untrusted input: a change without a string message
 * or a criticality level would crash the renderer, so malformed changes are
 * rejected at read time instead.
 *
 * @param value - The parsed JSON value
 * @returns `true` when the value has the {@link SchemaChange} shape
 */
export const isSchemaChange = (value: unknown): value is SchemaChange => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.message !== "string") {
    return false;
  }
  const criticality = candidate.criticality as Record<string, unknown> | null;
  return (
    typeof criticality === "object" &&
    criticality !== null &&
    typeof criticality.level === "string"
  );
};

/**
 * Type guard for a {@link ChangelogEntry} read back from untrusted storage
 * (the git history cache). Entries with a missing ref/date or malformed
 * changes are skipped with a warning instead of crashing the render.
 *
 * @param value - The parsed JSON value
 * @returns `true` when the value has the {@link ChangelogEntry} shape
 */
export const isChangelogEntry = (value: unknown): value is ChangelogEntry => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.ref === "string" &&
    typeof candidate.date === "string" &&
    (candidate.label === undefined || typeof candidate.label === "string") &&
    Array.isArray(candidate.changes) &&
    candidate.changes.every(isSchemaChange)
  );
};
