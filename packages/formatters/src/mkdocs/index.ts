/**
 * MkDocs formatter for GraphQL documentation output.
 *
 * Produces Markdown compatible with MkDocs admonitions, HTML details blocks,
 * and visible page headings.
 *
 * @packageDocumentation
 */

import type {
  AdmonitionType,
  Badge,
  CollapsibleOption,
  FrontMatterOptions,
  Maybe,
  MDXString,
  MetaInfo,
  RenderTypeEntitiesHook,
  TransformRenderedPageHook,
} from "@graphql-markdown/types";
import { indentMarkdownLines } from "@graphql-markdown/helpers";
import { MARKDOWN_EOL, MARKDOWN_EOP } from "@graphql-markdown/utils";
import {
  formatMDXBullet,
  formatMDXFrontmatterTitleOnly,
  formatMDXLink,
  formatMDXPermalink,
} from "../defaults.ts";
import { escapeMarkdownURL } from "../escape.ts";
import {
  createDeprecatedRenderHook,
  createInternalLinksRewriter,
} from "../output.ts";
import type { RewritingFormatter } from "../output.ts";

export const __default: {
  formatMDXBullet: typeof formatMDXBullet;
  formatMDXLink: typeof formatMDXLink;
  formatMDXPermalink: typeof formatMDXPermalink;
} = {
  formatMDXBullet,
  formatMDXLink,
  formatMDXPermalink,
};

const ADMONITION_TYPE_MAP: Record<string, string> = {
  note: "note",
  tip: "tip",
  info: "info",
  warning: "warning",
  danger: "danger",
  deprecated: "warning",
  caution: "warning",
  success: "success",
};

// Python-Markdown admonition bodies must be indented by four spaces.
const ADMONITION_INDENT = 4;

const rewriteInternalLinks = createInternalLinksRewriter();

/**
 * Formats a badge as an inline HTML mark element.
 * @param badge - Badge data containing text and optional classname
 * @returns Formatted badge string
 */
export const formatMDXBadge = ({ text }: Badge): MDXString => {
  return `<mark class="gqlmd-mkdocs-badge">${text as string}</mark>` as MDXString;
};

/**
 * Formats an admonition using MkDocs Material `!!!` block syntax.
 * Content is indented by 4 spaces as required by the spec.
 * @param admonition - Admonition data with text, title, and type
 * @param _meta - Unused metadata parameter
 * @returns Formatted admonition string
 */
export const formatMDXAdmonition = (
  { text, title, type }: AdmonitionType,
  _meta: Maybe<MetaInfo>,
): MDXString => {
  const mkdocsType = ADMONITION_TYPE_MAP[type.toLowerCase()] ?? "note";
  const titleAttr = title ? ` "${title}"` : "";
  return `${MARKDOWN_EOP}!!! ${mkdocsType}${titleAttr}${MARKDOWN_EOL}${indentMarkdownLines(text, ADMONITION_INDENT, MARKDOWN_EOL)}${MARKDOWN_EOL}` as MDXString;
};

/**
 * Formats a collapsible block as an HTML `<details>` element.
 * @param option - Configuration for open/close label text
 * @returns Formatted collapsible string
 */
export const formatMDXDetails = ({
  dataOpen,
  dataClose,
}: CollapsibleOption): MDXString => {
  return `${MARKDOWN_EOP}<details>${MARKDOWN_EOL}<summary>${dataOpen}</summary>${MARKDOWN_EOL}${MARKDOWN_EOL}\r${MARKDOWN_EOL}${MARKDOWN_EOL}<em>${dataClose}</em>${MARKDOWN_EOL}</details>${MARKDOWN_EOP}` as MDXString;
};

/**
 * Formats page title as a visible H1 heading.
 * @param _props - Front matter options (unused)
 * @param formatted - Pre-formatted front matter lines
 * @returns Visible heading string, or empty string if no title is available
 */
export const formatMDXFrontmatter = (
  _props: Maybe<FrontMatterOptions>,
  formatted: Maybe<string[]>,
): MDXString => {
  return formatMDXFrontmatterTitleOnly(formatted);
};

/**
 * Formats a named entity as a backtick code span.
 * @param name - Entity name
 * @param parentType - Optional parent type name for qualified references
 * @returns Formatted entity reference string
 */
export const formatMDXNameEntity = (
  name: string,
  parentType?: Maybe<string>,
): MDXString => {
  const parentName = parentType ? `${parentType}.` : "";
  return `\`${parentName}${name}\`` as MDXString;
};

/**
 * Formats a "specified by" link as a standard Markdown link.
 * The URL is percent-encoded so it stays a single Markdown link destination.
 * @param url - URL to the specification
 * @returns Formatted specification link string
 */
export const formatMDXSpecifiedByLink = (url: string): MDXString => {
  return `[Specification ⎘](${escapeMarkdownURL(url)})` as MDXString;
};

/** File extension used for generated pages — MkDocs uses standard Markdown (.md) files. */
export const mdxExtension = ".md" as const;

/**
 * Page transform that rewrites generated absolute GraphQL-Markdown links
 * into page-relative `.md` links compatible with MkDocs validation.
 */
export const transformRenderedPage: TransformRenderedPageHook = (
  content,
  { filePath, outputDir, baseURL, linkRoot, knownDocPaths },
) => {
  return rewriteInternalLinks(
    content,
    filePath,
    outputDir,
    baseURL,
    linkRoot,
    knownDocPaths,
  );
};

/** @deprecated Use {@link transformRenderedPage}. Will be removed in a future version. */
export const afterRenderTypeEntitiesHook: RenderTypeEntitiesHook =
  createDeprecatedRenderHook("mkdocs", transformRenderedPage);

export { formatMDXBullet, formatMDXPermalink } from "../defaults.ts";

/**
 * Creates an MkDocs Material formatter.
 * @param _meta - Unused metadata parameter
 * @returns A complete {@link RewritingFormatter} implementation for MkDocs Material output
 */
export const createMDXFormatter = (
  _meta?: Maybe<MetaInfo>,
): RewritingFormatter => {
  return {
    formatMDXBadge,
    formatMDXAdmonition,
    formatMDXBullet,
    formatMDXDetails,
    formatMDXFrontmatter,
    formatMDXLink,
    formatMDXNameEntity,
    formatMDXPermalink,
    formatMDXSpecifiedByLink,
    transformRenderedPage,
  };
};
