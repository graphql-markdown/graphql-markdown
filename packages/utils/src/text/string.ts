/**
 * Library of helpers for formatting strings.
 *
 * @packageDocumentation
 */

import type { Maybe } from "@graphql-markdown/types";

/**
 * Replaces diacritics by non-diacritic equivalent characters.
 *
 *
 * @param str - the string to be transformed.
 *
 * @returns a string with diacritic characters replaced, or an empty string if `str` is not a valid string.
 *
 *  * @example
 * ```js
 * import { replaceDiacritics } from "@graphql-markdown/utils/string";
 *
 * replaceDiacritics("Âéêś"); // Expected result: "Aees"
 * ```
 *
 * @see [StackOverflow source](https://stackoverflow.com/a/37511463)
 *
 */
export const replaceDiacritics = (str: Maybe<string>): string => {
  if (typeof str !== "string") {
    return "";
  }
  return str
    .toString()
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "");
};

/**
 * Returns a string pruned on both start and end, similar to `trim()` but with any substring.
 *
 * @internal
 *
 * @param str - the string to be pruned.
 * @param substr - the substring to be removed from `str`.
 *
 * @returns a pruned string, or an empty string if `str` is not a valid string.
 *
 * @example
 * ```js
 * import { prune } from "@graphql-markdown/utils/string";
 *
 * const text = "**The quick brown fox jumps over the lazy dog.**";
 *
 * prune(text, "**");
 * // Expected result: "The quick brown fox jumps over the lazy dog."
 * ```
 *
 */
export const prune = (str: Maybe<string>, substr: string = ""): string => {
  if (typeof str !== "string") {
    return "";
  }

  if (substr.length === 0) {
    return str;
  }

  let res = str;
  res = res.startsWith(substr) ? res.slice(substr.length) : res;
  res = res.endsWith(substr) ? res.slice(0, -substr.length) : res;
  return res;
};

/**
 * Returns a string after applying a transformation function.
 * By default `splitter` expression will split the string into words, where non-alphanum chars are considered as word separators.
 * `separator` will be used for joining the words back together.
 * {@link prune} using `separator` is applied to the result of the transformation.
 *
 * @internal
 *
 * @param str - the string to be transformed.
 * @param transformation - optional transformation callback function.
 * @param separator - optional character separator for word-based transformation.
 * @param splitter - optional regex or string rule for splitting string into word.
 *
 * @returns a transformed string, or an empty string if `str` is not a valid string.
 *
 * @example
 * ```js
 * import { stringCaseBuilder } from "@graphql-markdown/utils/string";
 *
 * const text = "The quick brown fox jumps over the lazy dog.";
 * const transformation = (word: string): string => `*${word}*`
 *
 * stringCaseBuilder(text, transformation, " ");
 * // Expected result: "*The* *quick* *brown* *fox* *jumps* *over* *the* *lazy* *dog*"
 * ```
 *
 */
export const stringCaseBuilder = (
  str: Maybe<string>,
  transformation?: Maybe<(word: string) => string>,
  separator?: string,
  splitter: RegExp | string = /[^0-9A-Za-z]+/g,
): string => {
  if (typeof str !== "string") {
    return "";
  }

  if (typeof transformation !== "function") {
    return str;
  }

  const stringCase = replaceDiacritics(str)
    // single-char lookarounds keep matching linear (no polynomial ReDoS on long runs)
    .replaceAll(/(?<=[a-z\d])(?=[A-Z])/g, " ")
    .replaceAll(/(?<=[a-z])(?=\d)/g, " ")
    .replaceAll(/(?<=\d)(?=[a-z])/g, " ")
    .split(splitter)
    .filter((word) => {
      return word.length > 0;
    })
    .map((word: string): string => {
      return transformation(word);
    })
    .join(separator);
  return prune(stringCase, separator);
};

// Hexadecimal radix for code point formatting.
const HEX_RADIX = 16;
// HTML numeric references are conventionally zero-padded to four hex digits.
const UNICODE_HEX_DIGITS = 4;

/**
 * Converts a character to its equivalent HTML unicode representation `&#x0000`.
 *
 * @internal
 *
 * @param char - the character to be transformed.
 *
 * @returns a HTML unicode representation of `char`, or an empty string if `char` is not a valid string.
 *
 * @example
 * ```js
 * import { toHTMLUnicode } from "@graphql-markdown/utils/string";
 *
 * toHTMLUnicode("%"); // Expected result: "&#x0025;"
 * ```
 *
 */
export const toHTMLUnicode = (char: Maybe<string>): string => {
  if (typeof char !== "string") {
    return "";
  }
  const unicodeChar =
    char
      .codePointAt(0)
      ?.toString(HEX_RADIX)
      .padStart(UNICODE_HEX_DIGITS, "0") ?? "";
  return `&#x${unicodeChar.toUpperCase()};`;
};

const MDX_SPECIAL_CHARS = /[{<_*>}]/g;
// MDC (Nuxt Content, remark-mdc) turns `:name` into an inline component when
// the colon follows start-of-text, whitespace, `[`, `*`, `_`, `(` or `|` (the
// start of a GFM table cell), and the name starts with an ASCII letter. Block
// components (`::name`, `:::name`) are covered too: their first colon matches,
// and the remaining colons then follow the `;` of the escaped reference, so
// they are inert. Other colons (URLs, `10:30`, `std::string`, `: 1`) are left
// untouched.
const MDC_COMPONENT_COLON = /(?<=^|[\s[*_(|]):(?=:*[A-Za-z])/g;
// MDX disables indented code, so micromark then accepts fences with any
// indentation (CommonMark: up to 3 spaces). Fence-like and closing-fence lines
// are therefore matched with any leading whitespace.
const FENCE_LIKE_LINE = /^[ \t]*(?:`{3,}|~{3,})/;
// A fence every renderer opens: at column 0, with an info string Python-Markdown
// (MkDocs, Pelican) accepts, i.e. `[\w#.+-]*` optionally surrounded by spaces
// (no tabs); other info strings make it treat the line as plain text.
const TRUSTED_FENCE_OPENER = /^(`{3,})[ ]*[\w#.+-]*[ ]*$/;
// Any line a renderer may take as a closing fence (any indentation, tabs).
const BACKTICK_FENCE_CLOSER = /^[ \t]*(`+)[ \t]*$/;
// The only closer all renderers agree on: column 0, spaces only after it.
const EXACT_FENCE_CLOSER = /^(`+) *$/;
// A backtick run followed by another backtick on its line is never a fence
// (backtick fence info strings cannot hold backticks), only inline code.
const NON_FENCE_BACKTICK_LINE = /^[ \t]*`{3,}(?!`)[^`]*`/;
// Link destinations and titles (`](`), and reference definitions (`]:`), are
// parsed before code spans and may continue onto later lines.
const LINK_DESTINATION = /\]\(|\]:/;

const escapeMDXText = (text: string): string => {
  // Order matters: the lookbehind of MDC_COMPONENT_COLON must see raw `_`/`*`.
  return text
    .replaceAll(MDC_COMPONENT_COLON, toHTMLUnicode)
    .replaceAll(MDX_SPECIAL_CHARS, toHTMLUnicode);
};

const getBacktickRunLength = (text: string, index: number): number => {
  let end = index;
  while (text[end] === "`") {
    end += 1;
  }
  return end - index;
};

const isBackslashEscaped = (text: string, index: number): boolean => {
  let count = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    count += 1;
  }
  return count % 2 === 1;
};

/**
 * Returns the end index of the first backtick run of exactly `length`
 * starting at or after `from` in `line`, or `undefined` if there is none.
 */
const findInlineCloserEnd = (
  line: string,
  from: number,
  length: number,
): number | undefined => {
  let index = line.indexOf("`", from);
  while (index !== -1) {
    const runLength = getBacktickRunLength(line, index);
    if (runLength === length) {
      return index + runLength;
    }
    index = line.indexOf("`", index + runLength);
  }
  return undefined;
};

/**
 * Escapes one line outside its inline code spans, pairing backtick runs left
 * to right within the line as CommonMark does.
 *
 * `closed` is `false` when a backtick run stays unpaired: Markdown may pair it
 * with a run on a later line, so the caller must stop preserving code there.
 * A line containing `|` may be a GFM table row, whose cells are split before
 * code spans are parsed, so it is escaped entirely.
 */
const escapeMDXLine = (line: string): { text: string; closed: boolean } => {
  if (line.includes("|")) {
    return { text: escapeMDXText(line), closed: !line.includes("`") };
  }

  let text = "";
  let cursor = 0;
  let closed = true;
  let index = line.indexOf("`");

  while (index !== -1) {
    let runLength = getBacktickRunLength(line, index);
    // A backslash-escaped backtick is literal text, not part of an opener.
    if (isBackslashEscaped(line, index)) {
      index += 1;
      runLength -= 1;
    }
    const closerEnd =
      runLength > 0
        ? findInlineCloserEnd(line, index + runLength, runLength)
        : undefined;

    if (closerEnd === undefined) {
      closed &&= runLength === 0;
      index = line.indexOf("`", index + Math.max(runLength, 1));
      continue;
    }

    text += escapeMDXText(line.slice(cursor, index));
    text += line.slice(index, closerEnd);
    cursor = closerEnd;
    index = line.indexOf("`", closerEnd);
  }

  return { text: text + escapeMDXText(line.slice(cursor)), closed };
};

type FenceLineKind = "ambiguous" | "closer" | "content";

/**
 * Classifies a line inside a fence of `fenceLength` backticks. A line some
 * renderer may take as a closer (see BACKTICK_FENCE_CLOSER) is "closer" only
 * when it is an exact one, otherwise "ambiguous". Shared by the fence lookahead
 * and the line escaping so they cannot disagree.
 */
const classifyFenceLine = (
  line: string,
  fenceLength: number,
): FenceLineKind => {
  const candidate = BACKTICK_FENCE_CLOSER.exec(line);
  if (candidate === null || candidate[1].length < fenceLength) {
    return "content";
  }
  const exact = EXACT_FENCE_CLOSER.exec(line);
  return exact?.[1].length === fenceLength ? "closer" : "ambiguous";
};

const hasFenceCloser = (
  lines: string[],
  openerIndex: number,
  length: number,
): boolean => {
  for (let index = openerIndex + 1; index < lines.length; index += 1) {
    const kind = classifyFenceLine(lines[index], length);
    if (kind !== "content") {
      return kind === "closer";
    }
  }
  return false;
};

// The destination runs to a space or `)`, past tabs and line breaks:
// Python-Markdown (MkDocs, Pelican) keeps a line break inside it, other
// renderers may keep a tab, and browsers then drop both, so `java<LF>script:`
// must be checked whole. Tabs and line breaks in the captured destination are
// removed before the check, as browsers do.
const INLINE_LINK_DESTINATION = /\](?=\s*\(\s*<?([^ )]*))/g;
const LINK_REFERENCE_DEFINITION = /\](?=\s*:\s*<?(\S*))/g;
const HTTP_URL = /^https?:\/\//i;
// Characters browsers strip or reject inside a URL scheme: C0 controls and
// space (up to 0x20), DEL and C1 controls (0x7F to 0x9F).
const LAST_C0_OR_SPACE_CODE = 0x20;
const FIRST_DEL_OR_C1_CODE = 0x7f;
const LAST_C1_CODE = 0x9f;
const MAX_CODE_POINT = 0x10_ff_ff;
const SCHEME_SEPARATOR = /[/?#]/;
const BACKSLASH_ESCAPE = /\\([!-/:-@[-`{-~])/g;
const NUMERIC_CHAR_REFERENCE = /&#(?:x([0-9a-f]+)|(\d+));?/gi;
const NAMED_CHAR_REFERENCE = /&(colon|tab|newline|amp);/gi;
const DECIMAL_RADIX = 10;
const HEXADECIMAL_RADIX = 16;
// Code point standing for references that cannot be decoded; a control
// character, so the destination is rejected.
const INVALID_CODE_POINT_REPLACEMENT = "\u0000";
// Named character references decoded when checking a destination: the ones
// able to hide or break a scheme (`:`, tab, newline) and `&` itself. Other
// named references cannot produce scheme characters, so they are left as is.
const NAMED_CHAR_REFERENCES: Record<string, string> = {
  colon: ":",
  tab: "\t",
  newline: "\n",
  amp: "&",
};

// Tab and line breaks: browsers remove them from a URL before reading its
// scheme (WHATWG URL), so `java<LF>script:` is `javascript:`. They are removed
// the same way before the check, which also keeps a link whose title follows
// on the next line (`[a](./x<LF>"title")`).
const URL_STRIPPED_WHITESPACE = /[\t\n\r]/g;

const hasSchemeBreakingChar = (text: string): boolean => {
  return [...text].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return (
      code <= LAST_C0_OR_SPACE_CODE ||
      (code >= FIRST_DEL_OR_C1_CODE && code <= LAST_C1_CODE)
    );
  });
};

const decodeCodePoint = (digits: string, radix: number): string => {
  const codePoint = Number.parseInt(digits, radix);
  return codePoint > 0 && codePoint <= MAX_CODE_POINT
    ? String.fromCodePoint(codePoint)
    : INVALID_CODE_POINT_REPLACEMENT;
};

/**
 * Decodes, once, the HTML character references and Markdown backslash escapes
 * of a link destination, as a renderer does before the browser sees the URL.
 * Handles numeric (decimal and hexadecimal) references and the named ones in
 * {@link NAMED_CHAR_REFERENCES}.
 */
const decodeLinkDestination = (destination: string): string => {
  return destination
    .replaceAll(
      NUMERIC_CHAR_REFERENCE,
      (_match: string, hex?: string, decimal?: string) => {
        return hex === undefined
          ? decodeCodePoint(decimal ?? "", DECIMAL_RADIX)
          : decodeCodePoint(hex, HEXADECIMAL_RADIX);
      },
    )
    .replaceAll(NAMED_CHAR_REFERENCE, (_match: string, name: string) => {
      return NAMED_CHAR_REFERENCES[name.toLowerCase()];
    })
    .replaceAll(BACKSLASH_ESCAPE, "$1");
};

const hasScheme = (url: string): boolean => {
  const colon = url.indexOf(":");
  if (colon === -1) {
    return false;
  }
  const separator = url.search(SCHEME_SEPARATOR);
  return separator === -1 || separator > colon;
};

/**
 * Tells whether a link destination can be kept as a link: `http(s)` URLs, or
 * destinations without a scheme (relative paths, `/abs`, `#anchor`, `?q`).
 *
 * The destination is decoded first (see {@link decodeLinkDestination}), so
 * `&` in a query string is fine but entities and escapes hiding a scheme
 * (`javascript&#58;`, `&#106;avascript:`, `javascript\:`) are not. Control
 * characters, whitespace and leftover backslashes are rejected as browsers
 * ignore them inside schemes (`java\script:`, `java&Tab;script:`).
 */
const isSafeLinkDestination = (destination: string): boolean => {
  if (HTTP_URL.test(destination)) {
    return true;
  }
  const decoded = decodeLinkDestination(destination).replaceAll(
    URL_STRIPPED_WHITESPACE,
    "",
  );
  if (hasSchemeBreakingChar(decoded) || decoded.includes("\\")) {
    return false;
  }
  return HTTP_URL.test(decoded) || !hasScheme(decoded);
};

/** Escapes each unescaped `]` matched by `pattern` whose destination is unsafe. */
const neutralizeDestinations = (text: string, pattern: RegExp): string => {
  return text.replaceAll(
    pattern,
    (match: string, destination: string, offset: number) => {
      const keep =
        isBackslashEscaped(text, offset) || isSafeLinkDestination(destination);
      return keep ? match : String.raw`\]`;
    },
  );
};

/**
 * Escapes the `]` closing the text of links, images and reference
 * definitions whose destination is not safe (see {@link isSafeLinkDestination}),
 * so that Markdown renders them as literal text instead of a link.
 *
 * Runs on the whole text, code included: over-escaping inside code is
 * acceptable, consistent with the policy of {@link escapeMDX}. Telling code
 * apart here would need the exact fence and span rules of every renderer
 * (MDX closes indented fences and list items early), and a mismatch would
 * leave an unsafe link live.
 */
const neutralizeUnsafeLinks = (text: string): string => {
  return neutralizeDestinations(
    neutralizeDestinations(text, INLINE_LINK_DESTINATION),
    LINK_REFERENCE_DEFINITION,
  );
};

/** Line-by-line state of {@link escapeMDX}, with the escaped text of the line. */
interface EscapeState {
  trusted: boolean;
  fenceLength: number;
}
interface EscapeStep extends EscapeState {
  text: string;
}

/** Escapes a line inside a trusted fenced code block, closing the fence if needed. */
const escapeFencedLine = (line: string, fenceLength: number): EscapeStep => {
  const kind = classifyFenceLine(line, fenceLength);
  if (kind === "content") {
    return { text: line, trusted: true, fenceLength };
  }
  // An ambiguous closer is unreachable after hasFenceCloser; it is escaped
  // and stops trusting the rest in case renderers disagree on the fence end.
  return {
    text: kind === "closer" ? line : escapeMDXText(line),
    trusted: kind === "closer",
    fenceLength: 0,
  };
};

/** Escapes a fence-like line: opens a trusted fence or stops trusting the rest. */
const escapeFenceLikeLine = (
  lines: string[],
  lineIndex: number,
  line: string,
): EscapeStep => {
  const opener = TRUSTED_FENCE_OPENER.exec(line);
  if (
    lineIndex > 0 &&
    opener !== null &&
    hasFenceCloser(lines, lineIndex, opener[1].length)
  ) {
    return { text: line, trusted: true, fenceLength: opener[1].length };
  }
  return { text: escapeMDXText(line), trusted: false, fenceLength: 0 };
};

/** Escapes a line outside code, while the previous lines are still trusted. */
const escapeTrustedLine = (
  lines: string[],
  lineIndex: number,
  line: string,
): EscapeStep => {
  if (FENCE_LIKE_LINE.test(line) && !NON_FENCE_BACKTICK_LINE.test(line)) {
    return escapeFenceLikeLine(lines, lineIndex, line);
  }
  if (LINK_DESTINATION.test(line)) {
    return { text: escapeMDXText(line), trusted: false, fenceLength: 0 };
  }
  const { text, closed } = escapeMDXLine(line);
  return { text, trusted: closed, fenceLength: 0 };
};

/** Escapes one line of {@link escapeMDX} given the state left by the previous one. */
const escapeNextLine = (
  lines: string[],
  lineIndex: number,
  line: string,
  state: EscapeState,
): EscapeStep => {
  if (!state.trusted) {
    return { text: escapeMDXText(line), trusted: false, fenceLength: 0 };
  }
  if (state.fenceLength > 0) {
    return escapeFencedLine(line, state.fenceLength);
  }
  return escapeTrustedLine(lines, lineIndex, line);
};

/**
 * Returns a string with MDX special characters converted to HTML unicode using {@link toHTMLUnicode}.
 * List of special characters: `{`, `<`, `>`, `}`, `_`, `*`, and `:` at the
 * start of an MDC component name (e.g. `::name` or ` :name`), which would
 * otherwise inject components on MDC renderers such as Nuxt Content.
 *
 * Characters inside code are not converted, but only where Markdown is
 * certain to parse the same code boundaries; anything ambiguous is escaped.
 * Over-escaping only affects readability, while under-escaping would let
 * schema text inject raw HTML/MDX. Code is preserved in:
 * - inline code spans paired within a single line, on lines without `|`
 *   (GFM table cells), `](` or `]:` (link destinations and titles);
 * - fenced code blocks opened by 3+ backticks at column 0 of a line other than
 *   the first, with an empty info string or one matching `[\w#.+-]*`
 *   (Python-Markdown's rule), closed by an identical fence at column 0
 *   followed by spaces only, with no other closing-fence-like line before it.
 *
 * Once a line leaves a backtick run unpaired, holds a link destination, or is
 * a fence-like line not matching the rule above (indented, tilde, or on the
 * first line), Markdown may pair later backticks differently, so everything
 * after it is escaped.
 *
 * @internal
 *
 * @param str - the string to be transformed.
 *
 * @returns a string with MDX special characters replaced by HTML unicode equivalents.
 *
 * @example
 * ```js
 * import { escapeMDX } from "@graphql-markdown/utils/string";
 *
 * escapeMDX("{MDX} <special> characters");
 * // Expected result: "&#x007B;MDX&#x007D; &#x003C;special&#x003E; characters"
 *
 * escapeMDX("`{MDX}` `<special>` characters");
 * // Expected result: "`{MDX}` `<special>` characters"
 * ```
 *
 */
export const escapeMDX = (str: unknown): string => {
  // CommonMark treats `\r\n` and `\r` as line endings too; normalise them so
  // the line-based checks see the same lines Markdown does.
  const lines = neutralizeUnsafeLinks(
    String(str).replaceAll(/\r\n?/g, "\n"),
  ).split("\n");
  const output: string[] = [];
  let state: EscapeState = { trusted: true, fenceLength: 0 };

  for (const [lineIndex, line] of lines.entries()) {
    const step = escapeNextLine(lines, lineIndex, line, state);
    output.push(step.text);
    state = step;
  }

  return output.join("\n");
};

/**
 * Returns a string with the 1st character in uppercase.
 *
 * @param str - the string to be transformed.
 *
 * @returns a string with the 1st character in uppercase, or an empty string if `str` is not a valid string.
 *
 * @example
 * ```js
 * import { firstUppercase } from "@graphql-markdown/utils/string";
 *
 * firstUppercase("the quick Brown Fox");
 * // Expected result: "The quick Brown Fox"
 * ```
 *
 */
export const firstUppercase = (str: Maybe<string>): string => {
  if (typeof str !== "string") {
    return "";
  }
  const sliceUppercase = str.slice(0, 1).toUpperCase();
  const sliceDefaultCase = str.slice(1);
  return `${sliceUppercase}${sliceDefaultCase}`;
};

/**
 * Returns a string in lowercase excepted for the 1st character capitalized using {@link firstUppercase}.
 *
 * @param str - the string to be transformed.
 *
 * @returns a capitalized string, or an empty string if `str` is not a valid string.
 *
 * @example
 * ```js
 * import { capitalize } from "@graphql-markdown/utils/string";
 *
 * capitalize("the quick Brown Fox");
 * // Expected result: "The quick brown fox"
 * ```
 */
export const capitalize = (str: Maybe<string>): string => {
  if (typeof str !== "string") {
    return "";
  }
  return firstUppercase(str.toLowerCase());
};

/**
 * Applies {@link firstUppercase} using {@link stringCaseBuilder} to every word of a string with `space` character as separator.
 *
 * @param str - the string to be transformed.
 *
 * @returns a string converted to start case, or an empty string if `str` is not a valid string.
 *
 * @example
 * ```js
 * import { startCase } from "@graphql-markdown/utils/string";
 *
 * startCase("the quick Brown Fox");
 * // Expected result: "The Quick Brown Fox"
 * ```
 */
export const startCase = (str: Maybe<string>): string => {
  return stringCaseBuilder(str, firstUppercase, " ");
};

/**
 * Returns a lowercase string with `-` as replacement for non alphanum characters using {@link stringCaseBuilder}.
 *
 *
 * @param str - the string to be transformed.
 *
 * @returns a string converted to start case, or an empty string if `str` is not a valid string.
 *
 * @example
 * ```js
 * import { kebabCase } from "@graphql-markdown/utils/string";
 *
 * kebabCase("The quick brown Fox");
 * // Expected result: "the-quick-brown-fox"
 * ```
 *
 */
export const kebabCase = (str: Maybe<string>): string => {
  return stringCaseBuilder(
    str,
    (word: string) => {
      return word.toLowerCase();
    },
    "-",
  );
};

/**
 * Alias of {@link kebabCase}.
 *
 * @see kebabCase
 */
/** @alias */
export const slugify: typeof kebabCase = kebabCase;

/**
 * Returns a stringified version of the variable.
 *
 *
 * @param variable - the variable to be transformed.
 *
 * @returns a string
 */
export const toString: StringConstructor = String;

/** Characters that would end or break a Markdown/MDX link destination. */
const MARKDOWN_URL_UNSAFE_CHARS = /[\p{Cc}\s"'()<>\\`[\]{}|^]/gu;

/** Highest 7-bit ASCII code point; anything above is encoded as UTF-8. */
const MAX_ASCII_CODE = 0x7f;

/**
 * Percent-encodes the characters that could end a Markdown link destination
 * or start markup when the value is written as plain text. Control characters
 * and whitespace are encoded too, which keeps the value a single link
 * destination. ASCII characters are encoded as `%XX` with uppercase hex;
 * non-ASCII characters are encoded as UTF-8 percent sequences. `%` is left
 * as is, so a value that already holds percent escapes (`%20`) keeps them
 * instead of being encoded twice; a literal `%` must be passed as `%25`.
 *
 * @param value - Raw value to escape
 * @returns Value with Markdown-significant characters percent-encoded
 */
export const escapeMarkdownURL = (value: string): string => {
  return value.replaceAll(MARKDOWN_URL_UNSAFE_CHARS, (char: string): string => {
    const code = char.codePointAt(0) ?? 0;
    if (code > MAX_ASCII_CODE) {
      return encodeURIComponent(char);
    }
    return `%${code.toString(HEX_RADIX).toUpperCase().padStart(2, "0")}`;
  });
};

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
