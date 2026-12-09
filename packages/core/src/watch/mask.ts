/**
 * Masking of credentials in schema pointers, for logs.
 *
 * @module watch/mask
 */

const MASK = "***";
const SCHEME_URL = /^[a-z][a-z0-9+.-]*:\/\//i;
// A URL inside free text ends at whitespace, a quote, `)` or `>`. A `;` inside
// it, as in `?a=1;token=x`, stays part of it so the whole query is masked;
// trailing ones (graphql-tools' "in: <pointer>; - <error>") are not.
const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s"'`)>]+/gi;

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

/**
 * Masks every URL found in a text, such as a loader error message.
 *
 * @param text - Text that may contain URLs with credentials.
 * @returns The text with each URL masked, the rest left unchanged.
 */
export const maskUrlsInText = (text: string): string => {
  return text.replace(URL_IN_TEXT, (match) => {
    let end = match.length;
    while (end > 0 && match[end - 1] === ";") end -= 1;
    return maskPointer(match.slice(0, end)) + match.slice(end);
  });
};
