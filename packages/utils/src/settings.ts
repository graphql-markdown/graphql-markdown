/**
 * Helpers to report malformed or unsupported configuration settings.
 *
 * @packageDocumentation
 */

/**
 * Levenshtein distance between two strings, compared case-insensitively.
 * @internal
 */
const editDistance = (a: string, b: string): number => {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  let previous = Array.from({ length: right.length + 1 }, (_, index) => {
    return index;
  });
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[right.length];
};

/** Keys this short are too easily confused to tolerate more than one typo. */
const SHORT_KEY_MAX_LENGTH = 4;

/**
 * Returns the supported setting closest to `key` when it looks like a typo,
 * i.e. within one edit for short names and two for longer ones.
 * @internal
 */
export const suggestSetting = (
  key: string,
  supported: ReadonlySet<string>,
): string | undefined => {
  const maxDistance = key.length > SHORT_KEY_MAX_LENGTH ? 2 : 1;
  let best: string | undefined;
  let bestDistance = maxDistance + 1;
  for (const candidate of supported) {
    const distance = editDistance(key, candidate);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
};

/**
 * Describes a malformed config value for an error message.
 *
 * @param value - The malformed value (any type: config files are untrusted).
 * @returns `"an array"` for arrays, else the stringified value.
 * @internal
 */
export const describeInvalidValue = (value: unknown): string => {
  return Array.isArray(value) ? "an array" : String(value);
};

/**
 * Finds the unsupported keys of a config object and formats them for an error
 * message, appending a "did you mean" suggestion when a supported setting
 * looks like a typo.
 *
 * @param config - The config object to check.
 * @param supported - The supported setting names.
 * @returns The singular/plural `label` and the comma-separated `names`, or
 *   `undefined` when every key is supported.
 * @internal
 */
export const describeUnsupportedSettings = (
  config: unknown,
  supported: Set<string>,
): { label: string; names: string } | undefined => {
  const unsupported = Object.keys(config as Record<string, unknown>).filter(
    (key) => {
      return !supported.has(key);
    },
  );
  if (unsupported.length === 0) {
    return undefined;
  }
  const label = unsupported.length === 1 ? "setting" : "settings";
  const names = unsupported
    .map((key) => {
      const suggestion = suggestSetting(key, supported);
      return suggestion === undefined
        ? `"${key}"`
        : `"${key}" (did you mean "${suggestion}"?)`;
    })
    .join(", ");
  return { label, names };
};
