/**
 * Masking of credentials in schema pointers, for logs.
 *
 * @module watch/mask
 */

const MASK = "***";
const SCHEME_URL = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * Masks the credentials of a schema pointer: URL user info and every query
 * value (tokens often travel there). Other pointers are returned untouched.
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
    return decodeURIComponent(url.toString());
  } catch {
    return MASK;
  }
};
