/**
 * Masking of credentials in schema pointers, for logs and errors.
 *
 * @module text/mask
 */

const MASK = "***";
const SCHEME_URL = /^[a-z][a-z0-9+.-]*:\/\//i;
const SCHEME_SEPARATOR = "://";
const SCHEME_CHAR = /[a-z0-9+.-]/i;
const SCHEME_START = /[a-z]/i;
// A URL inside free text ends at whitespace, a quote, `)` or `>`.
const URL_END_CHAR = /[\s"'`)>]/;
// A query value that holds nothing: `?token=`, or the `=` padding of a bare token.
const EMPTY_VALUE = /^=*$/;

// A parameter without a value may be a bare token: it is masked as a whole.
const maskParameter = ([key, value]: [string, string]): string => {
  return EMPTY_VALUE.test(value)
    ? MASK
    : new URLSearchParams([[key, MASK]]).toString();
};

// The masked form of a URL query, left as is when it holds no parameter.
const maskQuery = (url: URL): string => {
  const parameters = new Set(Array.from(url.searchParams, maskParameter));
  return parameters.size > 0
    ? `?${Array.from(parameters).join("&")}`
    : url.search;
};

/**
 * Masks the credentials of a schema pointer: URL user info, every query
 * value (the whole parameter when it has none, as it may be a bare token) and
 * the fragment (tokens often travel there). A token in the path cannot be
 * recognised and is not masked. Other pointers are returned untouched.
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
    if (url.search) url.search = maskQuery(url);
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
    const bodyStart = separator + SCHEME_SEPARATOR.length;
    // Only look for the end after a scheme: a long run of `://` stays linear.
    const end = start < separator ? urlEnd(text, separator) : bodyStart;
    if (end > bodyStart) {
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

/** A text to find, a pointer or its query, and the masked text for it. */
type Replacement = [search: string, masked: string];

// The query as written in the pointer: from `?` up to the fragment.
const getWrittenQuery = (pointer: string): string => {
  const [beforeFragment] = pointer.split("#", 1);
  return beforeFragment.slice(beforeFragment.indexOf("?"));
};

// A server may repeat the path and query only: the query is replaced too, as
// written and as `URL` encodes it.
const getQueryReplacements = (pointer: string): Replacement[] => {
  if (!SCHEME_URL.test(pointer)) return [];
  try {
    const url = new URL(pointer);
    // Empty for a `?` alone, which holds no secret.
    if (!url.search) return [];
    const masked = decodeURIComponent(maskQuery(url));
    const queries = new Set([getWrittenQuery(pointer), url.search]);
    return Array.from(queries, (query): Replacement => {
      return [query, masked];
    });
  } catch {
    return [];
  }
};

// Longest first, so a text that is part of another one does not break it.
const getReplacements = (pointers: readonly string[]): Replacement[] => {
  return pointers
    .flatMap((pointer): Replacement[] => {
      return [
        [pointer, maskPointer(pointer)],
        ...getQueryReplacements(pointer),
      ];
    })
    .filter(([search, masked]) => {
      return search !== masked;
    })
    .sort(([left], [right]) => {
      return right.length - left.length;
    });
};

// The exact pointers and queries go first: `maskUrlsInText` stops at characters
// such as `)` or a quote, which a password may hold.
const maskText = (
  text: string,
  replacements: readonly Replacement[],
): string => {
  const replaced = replacements.reduce((result, [search, masked]) => {
    return result.split(search).join(masked);
  }, text);
  return maskUrlsInText(replaced);
};

// `Reflect.set` does not throw on a read-only property.
const maskStringProperties = (
  error: Error,
  replacements: readonly Replacement[],
): void => {
  for (const key of Object.getOwnPropertyNames(error)) {
    const value: unknown = Reflect.get(error, key);
    if (typeof value !== "string") continue;
    const masked = maskText(value, replacements);
    if (masked !== value) Reflect.set(error, key, masked);
  }
};

// The errors an error wraps: its `cause` and the items of an `AggregateError`.
const getNestedErrors = (error: Error): unknown[] => {
  const cause: unknown = Reflect.get(error, "cause");
  const errors: unknown = Reflect.get(error, "errors");
  return Array.isArray(errors) ? [cause, ...errors] : [cause];
};

const maskError = (
  error: unknown,
  replacements: readonly Replacement[],
  seen: Set<Error>,
): void => {
  if (!(error instanceof Error) || seen.has(error)) return;
  seen.add(error);
  maskStringProperties(error, replacements);
  for (const nested of getNestedErrors(error)) {
    maskError(nested, replacements, seen);
  }
};

/**
 * Masks the credentials found in an error and the errors it wraps. The error is
 * changed in place: callers still read its class, `status` or `code`.
 *
 * @param error - Thrown value; anything but an `Error` is ignored.
 * @param pointers - Schema pointers that may appear in the error.
 */
export const maskErrorUrls = (
  error: unknown,
  pointers: readonly string[],
): void => {
  maskError(error, getReplacements(pointers), new Set());
};
