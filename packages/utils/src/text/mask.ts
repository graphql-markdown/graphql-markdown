/**
 * Masking of credentials in schema pointers, for logs and errors.
 *
 * @module text/mask
 */

const MASK = "***";
// `scheme://`, or a special scheme, which the URL parser reads without slashes.
const URL_PREFIX = /^(?:[a-z][a-z0-9+.-]*:\/\/|(?:https?|wss?):)/i;
// The URL parser drops these at both ends (C0 controls and space) ...
const LAST_EDGE_CHAR_CODE = 0x20;
// ... and these anywhere.
const REMOVED_CHARS = /[\t\n\r]/g;
const WHITESPACE = /\s/;
// A special scheme in free text with one slash or backslashes, as `https:/h`.
const MISTYPED_URL = /(?:https?|wss?):(?!\/\/)[\\/][^\s"'`)>]*/gi;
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

const isEdgeChar = (text: string, index: number): boolean => {
  return text.codePointAt(index)! <= LAST_EDGE_CHAR_CODE;
};

// The text as the URL parser reads it. Loops: an anchored `+$` regex is not
// linear on long runs of spaces.
const stripIgnoredChars = (text: string): string => {
  let start = 0;
  let end = text.length;
  while (start < end && isEdgeChar(text, start)) start += 1;
  while (end > start && isEdgeChar(text, end - 1)) end -= 1;
  return text.slice(start, end).replace(REMOVED_CHARS, "");
};

// The URL a pointer holds, or `undefined` when it is not a URL.
const toUrlText = (pointer: string): string | undefined => {
  const text = stripIgnoredChars(pointer);
  return URL_PREFIX.test(text) ? text : undefined;
};

/**
 * Masks the credentials of a schema pointer: URL user info, every query
 * value (the whole parameter when it has none, as it may be a bare token) and
 * the fragment (tokens often travel there). A token in the path cannot be
 * recognised and is not masked. Other pointers, and URLs without user info,
 * query and fragment, are returned untouched.
 *
 * @param pointer - Schema pointer as written in the configuration.
 * @returns The pointer that is safe to print.
 */
export const maskPointer = (pointer: string): string => {
  const text = toUrlText(pointer);
  if (text === undefined) return pointer;
  try {
    const url = new URL(text);
    // Nothing to mask: normalising would only alter the text around the URL.
    if (!(url.username || url.password || url.search || url.hash)) {
      return pointer;
    }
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

// Trailing `;` are not part of a URL (graphql-tools' "in: <pointer>; - <error>").
const trimmedEnd = (text: string, floor: number, end: number): number => {
  let trimmed = end;
  while (trimmed > floor && text[trimmed - 1] === ";") trimmed -= 1;
  return trimmed;
};

// Index where the URL whose `://` is at `separator` ends. A `;` inside it, as
// in `?a=1;token=x`, stays part of it so the whole query is masked. It also ends
// where another `scheme://` is glued to it, except in a query or a fragment,
// which must be masked with the URL they hold (`?next=https://...`).
const urlEnd = (text: string, separator: number): number => {
  const bodyStart = separator + SCHEME_SEPARATOR.length;
  let end = bodyStart;
  let inQuery = false;
  while (end < text.length && !URL_END_CHAR.test(text[end])) {
    inQuery ||= text[end] === "?" || text[end] === "#";
    if (!inQuery && text.startsWith(SCHEME_SEPARATOR, end)) {
      const next = schemeStart(text, end, bodyStart);
      if (next < end) return trimmedEnd(text, separator, next);
    }
    end += 1;
  }
  return trimmedEnd(text, separator, end);
};

const maskMistypedUrl = (match: string): string => {
  const end = trimmedEnd(match, 0, match.length);
  return maskPointer(match.slice(0, end)) + match.slice(end);
};

// Masks the `scheme://` URLs found inside a text.
const maskSchemeUrls = (text: string): string => {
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

/**
 * Masks every URL found in a text, such as a loader error message. A text that
 * is one URL is first masked as a whole, as it may hold `)`, a quote or `>`.
 *
 * @param text - Text that may contain URLs with credentials.
 * @returns The text with each URL masked, the rest left unchanged.
 */
export const maskUrlsInText = (text: string): string => {
  // Tested as the parser reads it: it ignores outer spaces and inner tabs.
  const url = toUrlText(text);
  const isOneUrl = url !== undefined && !WHITESPACE.test(url);
  // The scan below also runs on one URL: another may be glued to it, and
  // parsing the whole reads that one as a mere path.
  const whole = isOneUrl ? maskPointer(text) : text;
  return maskSchemeUrls(whole).replace(MISTYPED_URL, maskMistypedUrl);
};

/** A text to find, a pointer or its query, and the masked text for it. */
type Replacement = [search: string, masked: string];

const withoutFragment = (pointer: string): string => {
  return pointer.split("#", 1)[0];
};

// The query as written in the pointer: from `?` up to the fragment.
const getWrittenQuery = (pointer: string): string => {
  const beforeFragment = withoutFragment(pointer);
  return beforeFragment.slice(beforeFragment.indexOf("?"));
};

// A server may repeat the path and query only: the query is replaced too, as
// written and as `URL` encodes it.
const getQueryReplacements = (pointer: string): Replacement[] => {
  const text = toUrlText(pointer);
  if (text === undefined) return [];
  try {
    const url = new URL(text);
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

// The URL normalised by the parser (lower-case host, encoded space), if any.
const getNormalisedUrls = (pointer: string): string[] => {
  const text = toUrlText(pointer);
  if (text === undefined) return [];
  try {
    return [new URL(text).href];
  } catch {
    return [];
  }
};

// An error may hold the pointer as written or normalised, with or without its
// fragment.
const getPointerReplacements = (pointer: string): Replacement[] => {
  return [pointer, ...getNormalisedUrls(pointer)]
    .flatMap((url) => {
      return [url, withoutFragment(url)];
    })
    .map((url): Replacement => {
      return [url, maskPointer(url)];
    });
};

// Longest first, so a text that is part of another one does not break it.
const getReplacements = (pointers: readonly string[]): Replacement[] => {
  return pointers
    .flatMap((pointer): Replacement[] => {
      return [
        ...getPointerReplacements(pointer),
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
