/**
 * MDX rendering for the changelog: a "Schema changes" page with entries
 * newest first, each entry's changes grouped by criticality.
 *
 * All dynamic text (change messages, labels) goes through the same
 * `escapeMDX` escaping as schema descriptions, so hostile content embedded
 * in messages (descriptions, default values, directive arguments) or in tag
 * names cannot inject MDX. Entry labels are additionally stripped of control
 * characters and newlines ({@link sanitizeLabel}) before escaping. Long
 * messages are truncated to {@link MAX_MESSAGE_LENGTH}.
 *
 * @module
 */

import type {
  EntityLinkResolver,
  Formatter,
  SchemaChange,
} from "@graphql-markdown/types";
import { escapeMDX } from "@graphql-markdown/utils";

import { compareEntryDates, dateOnly } from "./entry/dates.ts";
import { sanitizeLabel } from "./entry/labels.ts";
import { escapeWithLinks } from "./message-links.ts";
import type { ChangelogEntry } from "./types.ts";

/**
 * Maximum length of a rendered change message. Longer messages are truncated
 * with an ellipsis, so a single verbose change cannot flood the page.
 */
export const MAX_MESSAGE_LENGTH: number = 500;

/** Matches a UTF-16 high (leading) surrogate. */
const HIGH_SURROGATE: RegExp = /^[\uD800-\uDBFF]$/;
/** Matches a UTF-16 low (trailing) surrogate. */
const LOW_SURROGATE: RegExp = /^[\uDC00-\uDFFF]$/;

/**
 * Plain markdown line opening each entry section covered by the change
 * badges: the same neutral wording on every marked entry (correct whatever
 * the `latest` mode), no HTML and no CSS class, so every formatter preset
 * renders it.
 */
const BADGED_ENTRY_MARKER: string = "*Latest changes*";

/** Options of {@link renderChangelog}. */
export interface RenderChangelogOptions {
  /**
   * The entries covered by the change badges, each marked with
   * {@link BADGED_ENTRY_MARKER}. Entries are matched by reference, so these
   * must be the objects of `entries`; none is marked when omitted.
   */
  badgedEntries?: readonly ChangelogEntry[];
}

/** Title of the rendered changelog page. */
const PAGE_TITLE: string = "Schema changes";

/**
 * Criticality groups, in rendering order. `UNKNOWN` changes are rendered in
 * an "Other" group rather than being dropped or downplayed to "Safe".
 */
const CRITICALITY_GROUPS: {
  level: SchemaChange["criticality"]["level"];
  title: string;
}[] = [
  { level: "BREAKING", title: "Breaking" },
  { level: "DANGEROUS", title: "Dangerous" },
  { level: "SAFE", title: "Safe" },
  { level: "UNKNOWN", title: "Other" },
];

/** Level used for changes whose criticality level is not recognized. */
const UNKNOWN_LEVEL: SchemaChange["criticality"]["level"] = "UNKNOWN";

/** The criticality levels that have their own group. */
const KNOWN_LEVELS = new Set<string>(
  CRITICALITY_GROUPS.map((group) => {
    return group.level;
  }),
);

/**
 * Prepares a change message for a single-line MDX bullet: truncated to
 * {@link MAX_MESSAGE_LENGTH}, newlines collapsed (a bullet must stay on one
 * line), then MDX-escaped like a description.
 *
 * @param message - The raw change message
 * @param resolveLink - Optional resolver linking top-level entities
 * @returns The escaped, single-line, truncated message
 */
const formatMessage = (
  message: string,
  resolveLink?: EntityLinkResolver,
): string => {
  let truncated = message;
  if (message.length > MAX_MESSAGE_LENGTH) {
    // Cut one earlier when the cut would split a surrogate pair.
    const splitsPair =
      LOW_SURROGATE.test(message.charAt(MAX_MESSAGE_LENGTH)) &&
      HIGH_SURROGATE.test(message.charAt(MAX_MESSAGE_LENGTH - 1));
    const cut = splitsPair ? MAX_MESSAGE_LENGTH - 1 : MAX_MESSAGE_LENGTH;
    truncated = `${message.slice(0, cut)}…`;
  }
  // Collapse any run of whitespace containing a line break (LF, CR, CRLF,
  // U+2028, U+2029) into a single space. Two simple single-class regexes
  // avoid the super-linear backtracking of a combined X*Y+X* pattern (S8786).
  const singleLine = truncated
    .replaceAll(/[\r\n\u2028\u2029]+/g, " ")
    .replaceAll(/[ \t]+/g, " ");
  return escapeWithLinks(singleLine, resolveLink);
};

/**
 * Renders the changes of an entry grouped by criticality, as `###` sections
 * of one-line bullets.
 *
 * @param entry - The changelog entry
 * @param resolveLink - Optional resolver linking top-level entities
 * @returns The lines of the groups
 */
const renderGroups = (
  entry: ChangelogEntry,
  resolveLink?: EntityLinkResolver,
): string[] => {
  const lines: string[] = [];
  for (const group of CRITICALITY_GROUPS) {
    const changes = entry.changes.filter((change) => {
      // Unrecognized levels are treated as UNKNOWN, never dropped.
      const level = KNOWN_LEVELS.has(change.criticality.level)
        ? change.criticality.level
        : UNKNOWN_LEVEL;
      return level === group.level;
    });
    if (changes.length === 0) {
      continue;
    }
    lines.push(`### ${group.title}`, "");
    for (const change of changes) {
      lines.push(`- ${formatMessage(change.message, resolveLink)}`);
    }
    lines.push("");
  }
  return lines;
};

/**
 * Renders the changelog entries as an MDX page: a title, then one section
 * per entry (newest first) with its changes grouped into Breaking /
 * Dangerous / Safe / Other.
 *
 * The page body is portable MDX (headings and bullets) so every formatter
 * preset renders it; the formatter is used for the page title when it
 * provides `formatMDXTitle` (some presets suppress or move the title
 * heading). Front matter and page placement are added by the caller, through
 * the formatter's front matter support.
 *
 * @param entries - The changelog entries (any order; sorted newest first)
 * @param formatter - The active formatter, when any
 * @param resolveLink - Optional resolver turning the quoted top-level entities
 *   of a message (types, directives) into links to their documentation page
 * @param options - The rendering options, see {@link RenderChangelogOptions}
 * @returns The MDX page content
 */
export const renderChangelog = (
  entries: ChangelogEntry[],
  formatter?: Formatter,
  resolveLink?: EntityLinkResolver,
  options: RenderChangelogOptions = {},
): string => {
  const lines: string[] = [];
  const title = formatter?.formatMDXTitle?.(PAGE_TITLE) ?? `# ${PAGE_TITLE}`;
  lines.push(title, "");

  // Sort by parsed timestamp, not string comparison: commit dates carry a
  // local UTC offset (%cI), the Unreleased entry uses UTC (Z), and snapshot
  // dates can be date-only — lexicographic order misorders those across time
  // zones. Invalid dates sort to the end; equal instants keep the original
  // order (stable tie-break on the original index).
  const sorted = entries
    .map((entry, index) => {
      return { entry, index };
    })
    .sort((a, b) => {
      const byDate = compareEntryDates(a.entry.date, b.entry.date);
      return byDate !== 0 ? byDate : a.index - b.index;
    })
    .map(({ entry }) => {
      return entry;
    });
  if (sorted.length === 0) {
    lines.push("_No schema changes recorded._", "");
    return lines.join("\n");
  }

  for (const entry of sorted) {
    // The label is sanitized (control characters and newlines stripped) before
    // MDX escaping, so a hostile date or tag name cannot inject heading
    // structure into the page.
    lines.push(
      `## ${escapeMDX(sanitizeLabel(entry.label ?? dateOnly(entry.date)))}`,
      "",
    );
    if (options.badgedEntries?.includes(entry) === true) {
      lines.push(BADGED_ENTRY_MARKER, "");
    }
    if (entry.changes.length === 0) {
      lines.push("_No changes._", "");
      continue;
    }
    // Not spread into `push`: an entry can hold more changes than a call accepts
    // arguments.
    for (const line of renderGroups(entry, resolveLink)) {
      lines.push(line);
    }
  }
  return lines.join("\n");
};
