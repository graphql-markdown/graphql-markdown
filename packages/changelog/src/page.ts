/**
 * The complete changelog page: the rendered body, titled through the active
 * formatter's front matter.
 *
 * @packageDocumentation
 */
import type {
  EntityLinkResolver,
  Formatter,
  FrontMatterOptions,
} from "@graphql-markdown/types";

import { formatFrontMatterObject, MARKDOWN_EOP } from "@graphql-markdown/utils";

import { selectBadgedEntries, type BadgeWindowOptions } from "./badges.ts";
import { renderChangelog } from "./render.ts";
import type { ChangelogEntry } from "./types.ts";

/** Front matter title and sidebar label of the changelog page. */
const CHANGELOG_PAGE_TITLE = "Changelog";

/**
 * Front matter key marking the changelog page, so a consumer (the Nuxt theme)
 * tells it from a schema entity named `Changelog` whatever its path or title.
 * Keep in sync with `CHANGELOG_PAGE_MARKER_KEY` in `@graphql-markdown/nuxt-theme`
 * (`constants.ts`), which cannot import this package.
 */
const CHANGELOG_PAGE_MARKER_KEY = "gqlmd_page";

/** Value of {@link CHANGELOG_PAGE_MARKER_KEY} on the changelog page. */
const CHANGELOG_PAGE_MARKER_VALUE = "changelog";

/** Indentation level of the front matter object (none: a flat block). */
const FRONT_MATTER_INDENT = -1;

/** A level-1 heading line. */
const TITLE_HEADING = /^# /m;

/** The line closing a YAML front matter block. */
const FRONT_MATTER_FENCE = "\n---";

/** The first heading of the rendered page, and the blank lines after it. */
const LEADING_HEADING = /^# [^\n]*\n+/;

/** Options of {@link renderChangelogPage}. */
export interface ChangelogPageOptions {
  /** The active formatter, when any */
  formatter?: Partial<Formatter>;
  /** The `docOptions.frontMatter` setting (`false` disables the front matter) */
  frontMatter?: FrontMatterOptions | null;
  /** Links the types and directives named in change messages to their page */
  resolveLink?: EntityLinkResolver;
  /**
   * The change badge settings and latest release, when the badges are on: the
   * entries the badges cover are then marked on the page (same selection as
   * the badge index, see {@link selectBadgedEntries}).
   */
  badges?: BadgeWindowOptions;
}

/**
 * The part of the formatter's block that renders on the page: everything
 * after the closing fence of a YAML front matter block (a `# ` line inside the
 * fence is a YAML comment, not a title), or the whole block when it has none.
 */
const visibleContent = (block: string): string => {
  if (!block.startsWith("---")) {
    return block;
  }
  const closing = block.indexOf(FRONT_MATTER_FENCE);
  return closing === -1 ? "" : block.slice(closing + FRONT_MATTER_FENCE.length);
};

/**
 * Prepends the front matter to the rendered body, as on type pages: skipped
 * when disabled in the configuration or when the formatter cannot format it.
 * A formatter whose front matter includes a visible heading (title-only
 * presets, or a block followed by `# Title`) already titles the page, so the
 * body's own first heading is dropped: the page must not start with two
 * level-1 headings.
 */
const withFrontMatter = (
  body: string,
  { formatter, frontMatter }: ChangelogPageOptions,
): string => {
  if (
    frontMatter === false ||
    typeof formatter?.formatMDXFrontmatter !== "function"
  ) {
    return body;
  }
  const props = {
    sidebar_label: CHANGELOG_PAGE_TITLE,
    [CHANGELOG_PAGE_MARKER_KEY]: CHANGELOG_PAGE_MARKER_VALUE,
  };
  const formatted = formatFrontMatterObject(
    { ...props, title: CHANGELOG_PAGE_TITLE },
    FRONT_MATTER_INDENT,
  );
  const block = formatter.formatMDXFrontmatter(props, formatted);
  if (!block) {
    return body;
  }
  const content = TITLE_HEADING.test(visibleContent(block))
    ? body.replace(LEADING_HEADING, "")
    : body;
  return `${block}${MARKDOWN_EOP}${content}`;
};

/**
 * Renders the whole changelog page.
 *
 * @param entries - The changelog entries, newest first
 * @param options - The formatter, the front matter setting and the entity
 *   link resolver and the change badge settings
 * @returns The page content, front matter included
 */
export const renderChangelogPage = (
  entries: ChangelogEntry[],
  options: ChangelogPageOptions = {},
): string => {
  const body = renderChangelog(
    entries,
    options.formatter as Formatter | undefined,
    options.resolveLink,
    {
      badgedEntries:
        options.badges === undefined
          ? undefined
          : selectBadgedEntries(entries, options.badges),
    },
  );
  return withFrontMatter(body, options);
};
