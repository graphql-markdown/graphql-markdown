/**
 * Generic MDX formatter for GraphQL documentation output.
 *
 * Produces framework-neutral `.mdx` pages: plain Markdown and JSX-safe HTML,
 * with no framework components and no `import` declarations.
 * Header permalinks are escaped (`\{#id\}`) so that they remain valid MDX.
 * YAML front matter is kept, and internal links are rewritten to page-relative paths.
 *
 * @packageDocumentation
 */

import type {
  AdmonitionType,
  CollapsibleOption,
  Maybe,
  MDXString,
  MetaInfo,
  RenderTypeEntitiesHook,
  TransformRenderedPageHook,
  TypeLink,
} from "@graphql-markdown/types";
import {
  appendExtensionToAbsolutePathWithoutExtension,
  quoteMarkdownLines,
} from "@graphql-markdown/helpers";
import { MARKDOWN_EOL, MARKDOWN_EOP } from "@graphql-markdown/utils";
import {
  formatMDXBadge,
  formatMDXBullet,
  formatMDXEscapedPermalink,
  formatMDXFrontmatter,
  formatMDXNameEntity,
  formatMDXSpecifiedByLink,
} from "../defaults.ts";
import {
  createDeprecatedRenderHook,
  createInternalLinksRewriter,
} from "../output.ts";
import type { RewritingFormatter } from "../output.ts";

/** Generic MDX pages use the `.mdx` extension. */
export const mdxExtension = ".mdx";

/**
 * Formats an admonition as a Markdown blockquote with a bold type/title label.
 * @param admonition - Admonition data with text, title, and type
 * @param _meta - Unused metadata parameter
 * @returns Formatted admonition string
 */
export const formatMDXAdmonition = (
  { text, title, type }: AdmonitionType,
  _meta: Maybe<MetaInfo>,
): MDXString => {
  const label = title?.trim() ? title.trim() : type.toUpperCase();
  return `${MARKDOWN_EOP}> **${label}**${MARKDOWN_EOL}>${MARKDOWN_EOL}${quoteMarkdownLines(text, MARKDOWN_EOL)}${MARKDOWN_EOP}` as MDXString;
};

/**
 * Formats a collapsible block as an HTML `<details>` element.
 * The output is split on `\r` by the printer into [openSection, closeSection].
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
 * Rewrites extensionless absolute links so they point to `.mdx` pages.
 * @param link - Link data with URL and text
 * @returns The link with `.mdx` appended to extensionless absolute paths
 */
export const formatMDXLink = (link: TypeLink): TypeLink => {
  const { url } = link;
  if (!url) {
    return link;
  }

  return {
    ...link,
    url: appendExtensionToAbsolutePathWithoutExtension(url, mdxExtension),
  };
};

export {
  formatMDXBadge,
  formatMDXBullet,
  formatMDXFrontmatter,
  formatMDXNameEntity,
  formatMDXSpecifiedByLink,
};

/**
 * Formats a header permalink with escaped braces (`\{#id\}`), valid in MDX.
 * @param id - The ID of the section header
 * @returns Escaped permalink string
 */
export const formatMDXPermalink: typeof formatMDXEscapedPermalink =
  formatMDXEscapedPermalink;

const rewriteInternalLinks = createInternalLinksRewriter(mdxExtension);

/**
 * Rewrites absolute generated doc links to page-relative `.mdx` paths, in memory before each page is written.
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
  createDeprecatedRenderHook("mdx", transformRenderedPage);

/**
 * Creates a generic MDX formatter.
 * @param _meta - Unused metadata parameter
 * @returns A complete {@link RewritingFormatter} implementation for generic MDX output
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
