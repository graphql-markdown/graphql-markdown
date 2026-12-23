/**
 * Entity links in changelog change messages: quoted schema coordinates
 * (`'Project'`, `'Project.archived'`, `'@deprecated'`) and type references
 * (`'[Project!]'`) are linked to the documentation page of their top-level
 * entity when a resolver finds one. Quoted user text is never linked.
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
 * A quoted schema coordinate or type reference in a change message:
 * `'Project'`, `'Project.archived'`, `'@deprecated'`, `'Query.search(query:)'`
 * or `'[Project!]!'`. Group 1 is the opening list wrappers, group 2 the
 * top-level entity, group 3 the optional member path (field and argument
 * names), group 4 the closing wrappers.
 */
const ENTITY_TOKEN =
  /'(\[*)(@?[A-Za-z_]\w*)((?:\.\w+)*(?:\(\w+:\))?)([!\]]*)'/g;

/**
 * The words that, right before a quoted identifier, mark it as naming a schema
 * entity (`Type 'A'`, `object type 'A'`, `Field 'A.b'`, `Directive '@x'`).
 * Other quoted identifiers (enum values, default values) must not link.
 */
const ENTITY_PREFIX =
  /\b(?:type|directive|interface|union|scalar|object|enum|input)\s+$/i;

/**
 * The words that mark a quoted identifier as a member (`Field 'A.b'`,
 * `Argument 'A.b.c'`, `Enum value 'A.B'`). Such a token links only when it
 * carries a member path, because a bare name after these words is a member
 * name, not a top-level type.
 */
const MEMBER_PREFIX = /\b(?:field|argument|enum value)\s+$/i;

/**
 * The words before a type reference, the only position where list and non-null
 * wrappers are accepted (`of type '[A!]'`, `changed type from 'A' to 'B!'`).
 */
const TYPE_REFERENCE_PREFIX =
  /(?:\bof type|\bchanged type from(?: '[[\]!\w]+' to)?)\s+$/;

/**
 * Message formats of GraphQL Inspector naming a top-level entity that no
 * prefix word identifies, matched on the text around the quoted name.
 */
const NAME_CONTEXTS: readonly { before: RegExp; after: RegExp }[] = [
  // `'A' object implements 'B' interface`, `'A' kind changed from ...`
  {
    before: /^$/,
    after: /^ (?:object (?:type no longer )?implements|kind changed from) /,
  },
  {
    before: /^'\w+' object (?:type no longer )?implements $/,
    after: /^ interface\b/,
  },
  // `Member 'A' was added to Union type 'B'`
  {
    before: /^Member $/,
    after: /^ was (?:added to|removed from) Union type /,
  },
  // `Schema query root type was changed from 'A' to 'B'`
  {
    before:
      /^Schema (?:query root|mutation|subscription) type was (?:set to|changed from(?: '\w+' to)?) $/,
    after: /^/,
  },
  // `Argument 'a' was added to '@x' on field 'A.b'`
  {
    before: /^Argument '\w+' was (?:added to|removed from) $/,
    after: /^ on /,
  },
];

/**
 * How many characters around a quoted token are read to identify it. Bounding
 * it keeps the work linear in the message length.
 */
const CONTEXT_LENGTH = 256;

/**
 * The opening quote of user-written text (description, default value,
 * deprecation reason). Nothing from there on is linked, except the names found
 * by {@link findNamesAfterUserText}.
 */
const USER_TEXT_OPENING =
  /(?:\b(?:description|default value|reason)(?: changed from)? |^(?:Description for|Deprecation reason on) .*? changed from )'/i;

/**
 * The entity names that the messages starting with a description put after it:
 * `... on type 'A' has changed to ...` and, at the very end of the message,
 * `... was added to enum value 'A.B'`. GraphQL Inspector escapes the quotes of
 * descriptions, so a description cannot reproduce these.
 */
const NAMES_AFTER_DESCRIPTION: readonly RegExp[] = [
  /' on type (?='\w+' has changed to ')/,
  /' was (?:added to|removed from) (?:enum value|input field|object type) (?='\w+(?:\.\w+)*'$)/,
];

/**
 * Finds the entity names placed after the user text of a message.
 *
 * @param text - The message
 * @returns The offsets of their opening quotes
 */
const findNamesAfterUserText = (text: string): Set<number> => {
  const offsets = new Set<number>();
  if (!text.startsWith("Description '")) {
    return offsets;
  }
  for (const pattern of NAMES_AFTER_DESCRIPTION) {
    const match = pattern.exec(text);
    if (match !== null) {
      offsets.add(match.index + match[0].length);
    }
  }
  return offsets;
};

/** A quoted token and the text around it. */
interface TokenContext {
  before: string;
  after: string;
  hasMembers: boolean;
  isWrapped: boolean;
}

/**
 * Whether the text around a quoted token shows that it names a schema entity.
 *
 * @param context - The token context
 * @returns `true` when the token can be linked
 */
const namesEntity = ({
  before,
  after,
  hasMembers,
  isWrapped,
}: TokenContext): boolean => {
  if (!hasMembers && TYPE_REFERENCE_PREFIX.test(before)) {
    return true;
  }
  if (isWrapped) {
    return false;
  }
  if (ENTITY_PREFIX.test(before)) {
    return true;
  }
  if (hasMembers) {
    return MEMBER_PREFIX.test(before);
  }
  return NAME_CONTEXTS.some((context) => {
    return context.before.test(before) && context.after.test(after);
  });
};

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

/** The first segment of a member path: `.search` in `.search(query:)`. */
const FIRST_MEMBER = /^\.\w+/;

/**
 * Finds the page of a schema coordinate: the one of the member itself when it
 * has one (the root fields, documented as operations), otherwise the one of its
 * top-level entity.
 *
 * @param entity - The top-level entity name
 * @param members - The member path, empty when there is none
 * @param resolveLink - The entity link resolver
 * @returns The linked name, the member path left after it and the page URL
 */
const resolveCoordinate = (
  entity: string,
  members: string,
  resolveLink: EntityLinkResolver,
): { name: string; rest: string; url: string | undefined } => {
  const member = FIRST_MEMBER.exec(members)?.[0];
  if (member !== undefined) {
    const name = `${entity}${member}`;
    const url = resolveLink(name);
    if (url !== undefined) {
      return { name, rest: members.slice(member.length), url };
    }
  }
  return { name: entity, rest: members, url: resolveLink(entity) };
};

/**
 * Escapes a message for MDX, linking the top-level entity of each quoted
 * schema coordinate or type reference when the resolver finds a page for it. Root
 * fields are linked to their operation page; other members (fields, arguments,
 * enum values) have no page and stay plain text after the link.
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
  const opening = USER_TEXT_OPENING.exec(clean);
  const userTextStart =
    opening === null
      ? Number.POSITIVE_INFINITY
      : opening.index + opening[0].length - 1;
  const namesAfterUserText = findNamesAfterUserText(clean);
  const marked = clean.replaceAll(
    ENTITY_TOKEN,
    (
      token,
      open: string,
      entity: string,
      members: string,
      close: string,
      offset: number,
    ) => {
      const end = offset + token.length;
      const isUserText =
        offset >= userTextStart && !namesAfterUserText.has(offset);
      if (
        isUserText ||
        !namesEntity({
          before: clean.slice(Math.max(0, offset - CONTEXT_LENGTH), offset),
          after: clean.slice(end, end + CONTEXT_LENGTH),
          hasMembers: members !== "",
          isWrapped: open !== "" || close !== "",
        })
      ) {
        return token;
      }
      const { name, rest, url } = resolveCoordinate(
        entity,
        members,
        resolveLink,
      );
      if (url === undefined || !isSafeUrl(url)) {
        return token;
      }
      links.push(
        `'${escapeMDX(open)}[${escapeMDX(name)}](${escapeMarkdownURL(url)})${escapeMDX(rest + close)}'`,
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
