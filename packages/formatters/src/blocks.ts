/**
 * Admonition, badge and collapsible block formatters shared by presets that
 * render GitHub-style alerts and raw HTML.
 *
 * @packageDocumentation
 */

import type {
  AdmonitionType,
  Badge,
  CollapsibleOption,
  Maybe,
  MDXString,
  MetaInfo,
} from "@graphql-markdown/types";
import { quoteMarkdownLines } from "@graphql-markdown/helpers";
import { MARKDOWN_EOL, MARKDOWN_EOP } from "@graphql-markdown/utils";

/**
 * Maps graphql-markdown admonition types to GitHub-style alert types.
 * @see https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#alerts
 */
const ALERT_TYPE_MAP: Record<string, string> = {
  note: "NOTE",
  tip: "TIP",
  info: "IMPORTANT",
  warning: "WARNING",
  danger: "CAUTION",
  deprecated: "WARNING",
  caution: "CAUTION",
  success: "NOTE",
};

/**
 * Formats a badge as a styled span element.
 * @param badge - Badge data containing the display text
 * @returns HTML `<span>` string with the `gqlmd-badge` class
 */
export const formatMDXBadge = ({ text }: Badge): MDXString => {
  return `<span class="gqlmd-badge">${text as string}</span>` as MDXString;
};

/**
 * Formats an admonition using GitHub-style alert syntax (`> [!TYPE]`).
 * The site must render alerts, as Docsify 5 does, or Hugo 0.132 or later.
 * @param admonition - Admonition data with text, optional title, and type (e.g. `note`, `warning`, `danger`) mapped via {@link ALERT_TYPE_MAP}
 * @param _meta - Unused metadata parameter
 * @returns Formatted blockquote alert string
 */
export const formatMDXAdmonition = (
  { text, title, type }: AdmonitionType,
  _meta: Maybe<MetaInfo>,
): MDXString => {
  const alertType = ALERT_TYPE_MAP[type.toLowerCase()] ?? "NOTE";
  const titleLine = title ? `${MARKDOWN_EOL}> **${title}**` : "";
  return `${MARKDOWN_EOP}> [!${alertType}]${titleLine}${MARKDOWN_EOL}${quoteMarkdownLines(text, MARKDOWN_EOL)}${MARKDOWN_EOL}` as MDXString;
};

/**
 * Formats a collapsible block as an HTML `<details>` element.
 * @param option - Configuration for open/close label text
 * @returns HTML `<details>`/`<summary>` block string
 */
export const formatMDXDetails = ({
  dataOpen,
  dataClose,
}: CollapsibleOption): MDXString => {
  return `${MARKDOWN_EOP}<details>${MARKDOWN_EOL}<summary>${dataOpen}</summary>${MARKDOWN_EOL}${MARKDOWN_EOL}\r${MARKDOWN_EOL}${MARKDOWN_EOL}<p><em>${dataClose}</em></p>${MARKDOWN_EOL}</details>${MARKDOWN_EOP}` as MDXString;
};
