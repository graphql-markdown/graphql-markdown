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

import type { Formatter, SchemaChange } from "@graphql-markdown/types";
import { escapeMDX } from "@graphql-markdown/utils";

import {
  compareEntryDates,
  dateOnly,
  sanitizeLabel,
  type ChangelogEntry,
} from "./types.ts";

/**
 * Maximum length of a rendered change message. Longer messages are truncated
 * with an ellipsis, so a single verbose change cannot flood the page.
 */
export const MAX_MESSAGE_LENGTH: number = 500;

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

/**
 * Prepares a change message for a single-line MDX bullet: truncated to
 * {@link MAX_MESSAGE_LENGTH}, newlines collapsed (a bullet must stay on one
 * line), then MDX-escaped like a description.
 *
 * @param message - The raw change message
 * @returns The escaped, single-line, truncated message
 */
const formatMessage = (message: string): string => {
  const truncated =
    message.length > MAX_MESSAGE_LENGTH
      ? `${message.slice(0, MAX_MESSAGE_LENGTH)}…`
      : message;
  // Collapse any run of whitespace containing a line break (LF, CR, CRLF,
  // U+2028, U+2029) into a single space. The two character classes are
  // disjoint (horizontal whitespace vs line breaks), so the regex has no
  // super-linear backtracking. NOSONAR: S8786.
  const singleLine = truncated.replaceAll(
    // NOSONAR: S8786 — disjoint classes, linear time
    /[^\S\r\n\u2028\u2029]*[\r\n\u2028\u2029]+[^\S\r\n\u2028\u2029]*/g,
    " ",
  );
  return escapeMDX(singleLine);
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
 * @returns The MDX page content
 */
export const renderChangelog = (
  entries: ChangelogEntry[],
  formatter?: Formatter,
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
    if (entry.changes.length === 0) {
      lines.push("_No changes._", "");
      continue;
    }
    for (const group of CRITICALITY_GROUPS) {
      const changes = entry.changes.filter((change) => {
        return change.criticality.level === group.level;
      });
      if (changes.length === 0) {
        continue;
      }
      lines.push(`### ${group.title}`, "");
      for (const change of changes) {
        lines.push(`- ${formatMessage(change.message)}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
};
