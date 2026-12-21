/**
 * Sanitization of changelog entry display labels.
 *
 * @module
 */

/** Char code below which characters are C0 controls (U+0000–U+001F). */
const C0_CONTROL_CHAR_CODE_BOUND: number = 0x20;
/** Char code of the DEL control character (U+007F). */
const DEL_CHAR_CODE: number = 0x7f;

/**
 * Matches C1 controls (U+0080–U+009F) and bidi/format controls (U+200E,
 * U+200F, U+202A–U+202E, U+2066–U+2069), which can visually reorder or hide
 * label text.
 */
const C1_AND_BIDI_CONTROLS: RegExp =
  /[\u0080-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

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
  return stripped
    .replaceAll(C1_AND_BIDI_CONTROLS, " ")
    .replace(/\s+/g, " ")
    .trim();
};
