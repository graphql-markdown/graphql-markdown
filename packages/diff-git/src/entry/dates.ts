/**
 * Date helpers for changelog entries.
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
 * A private copy of the one of `@graphql-markdown/changelog`, which cannot be
 * shared: cached entries hold labels computed with it, and the cache is
 * invalidated by the version of this package, so its changes must come with a
 * new version of this package.
 *
 * @param date - The strict ISO 8601 date
 * @returns The date part
 */
export const dateOnly = (date: string): string => {
  return date.slice(0, DATE_ONLY_LENGTH);
};
