/**
 * Date helpers for changelog entries: display, ordering and validation.
 *
 * @module
 */

/**
 * Length of the date part (`YYYY-MM-DD`) of an ISO 8601 date string.
 */
const DATE_ONLY_LENGTH: number = 10;

/**
 * Extracts the date part (`YYYY-MM-DD`) of a strict ISO 8601 date string,
 * for display labels.
 *
 * `@graphql-markdown/git-diff` has a private copy for the labels it caches, as
 * its cache is invalidated by its own version.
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
