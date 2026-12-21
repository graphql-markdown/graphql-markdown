/**
 * Entity links in changelog change messages: quoted schema coordinates
 * (`'Project'`, `'Project.archived'`, `'@deprecated'`) are linked to the
 * documentation page of their top-level entity when a resolver finds one.
 *
 * Resolved URLs are checked ({@link isSafeUrl}) and percent-encoded before
 * they are placed in a Markdown link target, and the message is escaped once,
 * as a whole, with `escapeMDX`.
 *
 * @module
 */

import type { EntityLinkResolver } from "@graphql-markdown/types";
import { escapeMarkdownURL, escapeMDX } from "@graphql-markdown/utils";

/**
 * A quoted schema coordinate in a change message: `'Project'`,
 * `'Project.archived'` or `'@deprecated'`. Group 1 is the top-level entity,
 * group 2 the optional member path (field or argument names).
 */
const ENTITY_TOKEN = /'(@?[A-Za-z_]\w*)((?:\.\w+)*)'/g;

/**
 * The words that, right before a quoted identifier, mark it as naming a schema
 * entity (`Type 'A'`, `object type 'A'`, `Field 'A.b'`, `Directive '@x'`).
 * Other quoted identifiers (enum values, default values) must not link.
 */
const ENTITY_PREFIX =
  /\b(?:type|directive|interface|union|scalar|object|enum|input)\s+$/i;

/**
 * The words that mark a quoted identifier as a member (`Field 'A.b'`,
 * `Argument 'A.b.c'`). Such a token links only when it carries a member path,
 * because a bare name after these words is a member name, not a top-level type.
 */
const MEMBER_PREFIX = /\b(?:field|argument)\s+$/i;

/** URL schemes a changelog link may use. */
const SAFE_SCHEMES: ReadonlySet<string> = new Set(["http", "https", "mailto"]);
/** Matches the scheme of an absolute URL. */
const URL_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/**
 * Control characters (including DEL) anywhere, or leading whitespace: browsers
 * strip them from URLs, which would unmask a `javascript:` scheme.
 */
const CONTROL_CHARS = /(?:^\s)|\p{Cc}/u;

/**
 * Whether a URL is relative or uses an allowed scheme (not `javascript:`,
 * `data:`, ...).
 *
 * @param url - The resolved page URL
 * @returns `true` when the URL can be linked
 */
const isSafeUrl = (url: string): boolean => {
  if (CONTROL_CHARS.test(url)) {
    return false;
  }
  const scheme = URL_SCHEME.exec(url)?.[1];
  return scheme === undefined || SAFE_SCHEMES.has(scheme.toLowerCase());
};

/** Private-use delimiters of a link placeholder, which `escapeMDX` leaves untouched. */
const PLACEHOLDER_OPEN = "\uE000";
const PLACEHOLDER_CLOSE = "\uE001";

/**
 * A placeholder is wrapped in curly braces, which `escapeMDX` encodes outside
 * inline code spans and keeps verbatim inside them. Which form survives the
 * escape therefore tells whether the token sat in a code span, without parsing
 * the spans here.
 */
const ESCAPED_PLACEHOLDER = /&#x007B;\uE000(\d+)\uE001&#x007D;/g;
const CODE_SPAN_PLACEHOLDER = /\{\uE000(\d+)\uE001\}/g;

/**
 * Escapes a message for MDX, linking the top-level entity of each quoted
 * schema coordinate when the resolver finds a page for it. Members (fields,
 * arguments) have no page of their own and stay plain text after the link.
 *
 * The message is escaped **once, as a whole**, with each link replaced by a
 * placeholder: `escapeMDX` keeps the content
 * of backtick code spans verbatim, so escaping the pieces around a link
 * separately would let a backtick in one piece pair with a backtick in
 * another once the pieces are joined, and leave raw markup outside the span.
 * The placeholders are swapped for the link markup afterwards.
 *
 * @param text - The single-line message
 * @param resolveLink - The optional entity link resolver
 * @returns The MDX-escaped message
 */
export const escapeWithLinks = (
  text: string,
  resolveLink: EntityLinkResolver | undefined,
): string => {
  // The delimiters are removed from the input first, so a message cannot
  // forge a placeholder of its own, whatever the link configuration.
  const clean = text.replaceAll(/[\uE000\uE001]/g, "");
  if (resolveLink === undefined) {
    return escapeMDX(clean);
  }
  const links: string[] = [];
  const tokens: string[] = [];
  const marked = clean.replaceAll(
    ENTITY_TOKEN,
    (token, entity: string, members: string, offset: number) => {
      const before = clean.slice(0, offset);
      const isLinkable =
        ENTITY_PREFIX.test(before) ||
        (members !== "" && MEMBER_PREFIX.test(before));
      if (!isLinkable) {
        return token;
      }
      const url = resolveLink(entity);
      if (url === undefined || !isSafeUrl(url)) {
        return token;
      }
      links.push(
        `'[${escapeMDX(entity)}](${escapeMarkdownURL(url)})${escapeMDX(members)}'`,
      );
      tokens.push(token);
      return `{${PLACEHOLDER_OPEN}${links.length - 1}${PLACEHOLDER_CLOSE}}`;
    },
  );
  return escapeMDX(marked)
    .replaceAll(ESCAPED_PLACEHOLDER, (_, index: string) => {
      return links[Number(index)] ?? "";
    })
    .replaceAll(CODE_SPAN_PLACEHOLDER, (_, index: string) => {
      return tokens[Number(index)] ?? "";
    });
};
