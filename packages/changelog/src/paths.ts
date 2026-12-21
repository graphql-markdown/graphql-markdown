/**
 * Path helpers for the changelog package.
 *
 * @module
 */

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
