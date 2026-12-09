/**
 * Masking of credentials in schema pointers, for logs.
 *
 * @module watch/mask
 */

const MASK = "***";
const SCHEME_URL = /^[a-z][a-z0-9+.-]*:\/\//i;
const SCHEME_SEPARATOR = "://";
const SCHEME_CHAR = /[a-z0-9+.-]/i;
const SCHEME_START = /[a-z]/i;
// A URL inside free text ends at whitespace, a quote, `)` or `>`.
const URL_END_CHAR = /[\s"'`)>]/;

/**
 * Masks the credentials of a schema pointer: URL user info, every query
 * value and the fragment (tokens often travel there). Other pointers are returned untouched.
 *
 * @param pointer - Schema pointer as written in the configuration.
 * @returns The pointer that is safe to print.
 */
export const maskPointer = (pointer: string): string => {
  if (!SCHEME_URL.test(pointer)) return pointer;
  try {
    const url = new URL(pointer);
    if (url.username) url.username = MASK;
    if (url.password) url.password = MASK;
    for (const key of new Set(url.searchParams.keys())) {
      url.searchParams.set(key, MASK);
    }
    if (url.hash) url.hash = MASK;
    return decodeURIComponent(url.toString());
  } catch {
    return MASK;
  }
};

// Index where the scheme ending at `separator` starts (no further back than
// `floor`): it must begin with a letter. Equals `separator` when there is none.
const schemeStart = (
  text: string,
  separator: number,
  floor: number,
): number => {
  let start = separator;
  while (start > floor && SCHEME_CHAR.test(text[start - 1])) start -= 1;
  while (start < separator && !SCHEME_START.test(text[start])) start += 1;
  return start;
};

// Index where the URL whose `://` is at `separator` ends. A `;` inside it, as
// in `?a=1;token=x`, stays part of it so the whole query is masked; trailing
// ones (graphql-tools' "in: <pointer>; - <error>") do not.
const urlEnd = (text: string, separator: number): number => {
  let end = separator + SCHEME_SEPARATOR.length;
  while (end < text.length && !URL_END_CHAR.test(text[end])) end += 1;
  while (end > separator && text[end - 1] === ";") end -= 1;
  return end;
};

/**
 * Masks every URL found in a text, such as a loader error message.
 *
 * @param text - Text that may contain URLs with credentials.
 * @returns The text with each URL masked, the rest left unchanged.
 */
export const maskUrlsInText = (text: string): string => {
  let masked = "";
  let copied = 0;
  // Start of the text a scheme may still extend back into.
  let floor = 0;
  let separator = text.indexOf(SCHEME_SEPARATOR);
  while (separator !== -1) {
    const start = schemeStart(text, separator, floor);
    const end = urlEnd(text, separator);
    const bodyStart = separator + SCHEME_SEPARATOR.length;
    if (start < separator && end > bodyStart) {
      masked += text.slice(copied, start) + maskPointer(text.slice(start, end));
      copied = end;
      floor = end;
    } else {
      // Not a URL: a later `://` inside this span may still start one.
      floor = bodyStart;
    }
    separator = text.indexOf(SCHEME_SEPARATOR, floor);
  }
  return masked + text.slice(copied);
};
