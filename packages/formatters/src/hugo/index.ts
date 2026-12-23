/**
 * Hugo formatter for GraphQL documentation output.
 *
 * Produces Markdown compatible with Hugo static site generator.
 * Uses GitHub-style alerts (Hugo 0.132+) for admonitions and
 * strips file extensions from internal links to match Hugo's URL routing.
 *
 * @packageDocumentation
 */

import type {
  Formatter,
  FrontMatterOptions,
  GenerateIndexMetafileHook,
  Maybe,
  MDXString,
  MetaInfo,
  TypeLink,
} from "@graphql-markdown/types";
import { extractFrontmatterTitle } from "@graphql-markdown/helpers";
import {
  FRONT_MATTER_DELIMITER,
  MARKDOWN_EOL,
  formatFrontMatterObject,
} from "@graphql-markdown/utils";
import {
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXDetails,
} from "../blocks.ts";
import {
  formatMDXBullet,
  formatMDXNameEntity,
  formatMDXPermalink,
  formatMDXSpecifiedByLink,
} from "../defaults.ts";
import { createSectionIndexHook } from "../output.ts";

export {
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXDetails,
} from "../blocks.ts";

/**
 * Formats YAML front matter wrapped in `---` delimiters, with page title rendered as H1 heading.
 * Falls back to serializing `props` via {@link formatFrontMatterObject} when `formatted` is not provided.
 * The title is extracted from the frontmatter lines and also rendered as a visible `# Title` heading,
 * since Hugo does not automatically display the frontmatter `title` field as page content.
 * @param props - Front matter options used as fallback when `formatted` is not provided
 * @param formatted - Pre-formatted front matter lines produced by the printer
 * @returns Formatted front matter block with H1 title heading, or empty string if no data
 */
export const formatMDXFrontmatter = (
  props: Maybe<FrontMatterOptions>,
  formatted: Maybe<string[]>,
): MDXString => {
  const lines = formatted ?? (props ? formatFrontMatterObject(props) : []);

  if (lines.length === 0) {
    return "" as MDXString;
  }

  const title = extractFrontmatterTitle(lines);

  const frontmatter = [
    FRONT_MATTER_DELIMITER,
    ...lines,
    FRONT_MATTER_DELIMITER,
  ].join(MARKDOWN_EOL);
  const heading = title ? `${MARKDOWN_EOL}${MARKDOWN_EOL}# ${title}` : "";

  return `${frontmatter}${heading}` as MDXString;
};

/**
 * Strips the `.md` extension from internal links.
 * Hugo serves pages at extensionless URLs — links with `.md` would 404 in the built site.
 * @param link - Link data with text and URL; `.md` extension is removed from the URL if present
 * @returns Link object with the cleaned URL
 */
export const formatMDXLink = ({ text, url }: TypeLink): TypeLink => {
  return {
    text,
    url: url.replace(/\.md$/, ""),
  };
};

export {
  formatMDXBullet,
  formatMDXNameEntity,
  formatMDXPermalink,
  formatMDXSpecifiedByLink,
} from "../defaults.ts";

/**
 * Creates a Hugo formatter.
 * @param _meta - Unused metadata parameter
 * @returns A complete {@link Formatter} implementation for Hugo output
 */
export const createMDXFormatter = (_meta?: Maybe<MetaInfo>): Formatter => {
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
  };
};

/** File extension used for generated pages — Hugo uses standard Markdown (.md) files. */
export const mdxExtension = ".md" as const;

/**
 * Lifecycle hook that generates a Hugo-compatible `_index.md` section index file.
 * The file is (re)created on every run with YAML frontmatter:
 * - `title`: the start-cased category name
 * - `type: docs`: required by the Hugo Book theme for sidebar rendering
 * - `bookCollapseSection: true`: collapses the section in the Hugo Book theme sidebar by default
 * @param event - Hook event whose `data` contains `dirPath` (target directory) and `category` (section name)
 */
export const beforeGenerateIndexMetafileHook: GenerateIndexMetafileHook =
  createSectionIndexHook("_index.md", () => {
    return ["type: docs", "bookCollapseSection: true"];
  });
