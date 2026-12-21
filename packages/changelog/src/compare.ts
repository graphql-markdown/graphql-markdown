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
