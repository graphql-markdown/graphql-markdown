/**
 * Cost limits of the git source.
 *
 * @module
 */

/**
 * Maximum number of revisions loaded to build the committed history. Commits
 * that change schema files without changing the schema give no entry, so the
 * entry cap alone does not bound the work. This allows ten loads for each of
 * the entries listed at most, and takes a few seconds for small schemas (about
 * 5 ms per revision of a one-type schema).
 */
export const MAX_LOADED_REVISIONS: number = 1_000;

/**
 * Maximum number of commits changing the schema that are loaded to find a
 * valid one to compare with: it bounds the cost of a long invalid history.
 */
export const MAX_BASELINE_LOOKBACK: number = 100;
