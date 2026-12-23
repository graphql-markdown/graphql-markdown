/**
 * YARD formatter for GraphQL documentation output.
 *
 * YARD (the Ruby documentation tool) renders the generated pages as "extra
 * files" (`yard doc - docs/graphql/index.md ...`) with its default kramdown
 * Markdown provider. Builds on the shared defaults and adapts the output to
 * YARD:
 * - no YAML front matter (YARD would print it as text), only a `# @title`
 *   metadata comment;
 * - every title is an `<h1 id="<name>-page">` heading, so no page name can
 *   take one of YARD's layout ids (`search`, `menu`, `toc`, …);
 * - internal links point to `file.<name>.html`, where YARD writes extra files;
 * - code fences use `~~~`, the only fence kramdown's own syntax knows, longer
 *   than any tilde line inside the block;
 * - headings are raised one level so the table of contents has no empty level;
 * - the flat hierarchy is always used: YARD names each page after its file
 *   basename only, and the flat hierarchy prefixes the kind (`objects-user.md`),
 *   so names stay unique;
 * - an `index.md` page listing every generated page is written at the end.
 *
 * @packageDocumentation
 */

import { join } from "node:path";

import type {
  AdmonitionType,
  Badge,
  CollapsibleOption,
  FrontMatterOptions,
  Maybe,
  MDXString,
  MetaInfo,
  OutputAdapter,
  RenderFilesHook,
  RenderTypeEntitiesHook,
  TransformRenderedPageHook,
  TypeLink,
} from "@graphql-markdown/types";
import { extractFrontmatterTitle } from "@graphql-markdown/helpers";
import { log, LogLevel } from "@graphql-markdown/logger";
import {
  firstUppercase,
  MARKDOWN_EOL,
  MARKDOWN_EOP,
  slugify,
} from "@graphql-markdown/utils";
import {
  formatMDXBullet,
  formatMDXNameEntity,
  formatMDXPermalink,
  formatMDXSpecifiedByLink,
} from "../defaults.ts";
import { createDeprecatedRenderHook, writeOutput } from "../output.ts";
import type { RewritingFormatter } from "../output.ts";

/** File extension used for generated pages. */
export const mdxExtension = ".md" as const;

/**
 * Turns the front matter title into a YARD `# @title` metadata comment.
 * YARD reads `# @key value` lines at the top of an extra file as metadata and
 * strips them along with the HTML comment, whereas YAML front matter would be
 * printed as text.
 * @param _props - Unused front matter options
 * @param formatted - Pre-formatted front matter lines produced by the printer
 * @returns The metadata comment, or an empty string when there is no title
 */
export const formatMDXFrontmatter = (
  _props: Maybe<FrontMatterOptions>,
  formatted: Maybe<string[]>,
): MDXString => {
  const title = extractFrontmatterTitle(formatted ?? []);
  if (!title) {
    return "" as MDXString;
  }
  return `<!--${MARKDOWN_EOL}# @title ${title}${MARKDOWN_EOL}-->${MARKDOWN_EOL}${MARKDOWN_EOL}` as MDXString;
};

/**
 * Formats the page title as an HTML level 1 heading with a `<name>-page` id.
 *
 * kramdown would give `# search` the id `search`, which is also the id of
 * YARD's mobile menu button: YARD's stylesheet hides `#search` on wide screens
 * and pins it to the top right corner otherwise, so the title would be hidden
 * or misplaced.
 * Every title gets the same suffixed id, so no page name can clash with YARD's
 * layout (`menu`, `footer`, `toc`, …).
 * @param title - The page title
 * @returns The `<h1 id="<name>-page">` heading
 */
export const formatMDXTitle = (title: string): MDXString => {
  return `<h1 id="${slugify(title)}-page">${title}</h1>` as MDXString;
};

/**
 * Returns the name YARD gives an extra file.
 * YARD writes every extra file at the site root as `file.<basename>.html`.
 * @param path - Path of the Markdown page
 * @returns The `file.<basename>.html` name
 */
export const yardPageName = (path: string): string => {
  const base = path
    .replaceAll("\\", "/")
    .replace(/\.mdx?$/i, "")
    .split("/")
    .pop()!;
  return `file.${base}.html`;
};

/**
 * Turns internal links into `file.<basename>.html` links.
 * External links, `#`-only links and links already in YARD form are returned
 * unchanged.
 * @param link - Link data with text and URL
 * @returns Link object with the YARD page as URL
 */
export const formatMDXLink = (link: TypeLink): TypeLink => {
  const { url } = link;
  if (
    !url ||
    /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url) ||
    url.startsWith("file.")
  ) {
    return link;
  }

  const [pathPart, ...anchor] = url.split("#");
  const path = pathPart
    .replaceAll("\\", "/")
    .replace(/^(\.\.?\/)+/, "")
    .replace(/^\/+/, "")
    .replace(/\.mdx?$/i, "");
  const hash = anchor.length > 0 ? `#${anchor.join("#")}` : "";
  return { ...link, url: `${yardPageName(path)}${hash}` };
};

/**
 * Formats a badge as YARD's own inline label (like `readonly`).
 * @param badge - Badge data containing text
 * @returns A `<span class="note title">` element, with `deprecated` when relevant
 */
export const formatMDXBadge = ({ text }: Badge): MDXString => {
  const label = text as string;
  const variant = /deprecated/i.test(label) ? " deprecated" : "";
  return `<span class="note title${variant}">${label}</span>` as MDXString;
};

/**
 * Formats an admonition as a YARD note block.
 * `markdown="1"` makes kramdown parse the Markdown inside the `div`.
 * @param admonition - Admonition data with text, title, and type
 * @param _meta - Unused metadata parameter
 * @returns Formatted admonition string
 */
export const formatMDXAdmonition = (
  { text, title, type }: AdmonitionType,
  _meta: Maybe<MetaInfo>,
): MDXString => {
  let variant = "";
  if (
    /deprecated/i.test(title ?? "") ||
    type === "warning" ||
    type === "danger"
  ) {
    variant = "deprecated";
  } else if (type === "caution") {
    variant = "todo";
  }
  const label = title?.trim() ? title.trim() : firstUppercase(type);
  const cls = variant ? `note ${variant}` : "note";
  return `${MARKDOWN_EOP}<div class="${cls}" markdown="1">${MARKDOWN_EOP}**${label}.** ${text.trim()}${MARKDOWN_EOP}</div>${MARKDOWN_EOP}` as MDXString;
};

/**
 * Formats a collapsible section (deprecated fields) as a bold label.
 *
 * kramdown would print the Markdown inside an HTML `<details>` block as text,
 * and a heading would break the page outline at varying nesting depths.
 *
 * The output is split on `\r` into [openSection, closeSection], as the printer
 * expects: the section items are inserted between the two halves.
 * @param option - Configuration for the section label
 * @returns Bold label + split marker
 */
export const formatMDXDetails = ({
  dataOpen,
}: CollapsibleOption): MDXString => {
  return `${MARKDOWN_EOP}**${firstUppercase(dataOpen.toLowerCase())}**${MARKDOWN_EOL}\r${MARKDOWN_EOP}` as MDXString;
};

export {
  formatMDXBullet,
  formatMDXNameEntity,
  formatMDXPermalink,
  formatMDXSpecifiedByLink,
} from "../defaults.ts";

interface Fence {
  char: string;
  length: number;
}

const fenceOf = (line: string): Maybe<RegExpExecArray> => {
  return /^([ \t]*)(`{3,}|~{3,})/.exec(line);
};

const closesFence = (line: string, fence: Fence): boolean => {
  const match = fenceOf(line);
  return (
    match?.[2].startsWith(fence.char) === true &&
    match[2].length >= fence.length &&
    line.slice(match[0].length).trim() === ""
  );
};

/**
 * Rewrites a backtick code block, `lines[open]` to `lines[close]`, with
 * tilde fences. kramdown closes a `~~~` fence on any line of at least as many
 * tildes, so the new fence is longer than every tilde run inside the block.
 */
const toTildeFence = (
  lines: string[],
  open: number,
  close: number,
  match: RegExpExecArray,
): void => {
  const longest = lines.slice(open + 1, close).reduce((max, line) => {
    return Math.max(max, /^[ \t]*(~+)/.exec(line)?.[1].length ?? 0);
  }, 2);
  const tildes = "~".repeat(longest + 1);
  const info = lines[open].slice(match[0].length).trim();
  const language = info ? ` ${info}` : "";
  lines[open] = `${match[1]}${tildes}${language}`;
  if (close < lines.length) {
    lines[close] = `${fenceOf(lines[close])![1]}${tildes}`;
  }
};

/**
 * Converts generated Markdown to what YARD's kramdown renders correctly.
 *
 * Outside code fences, headings `###` to `######` are raised one level (the
 * printer starts sections at `###`, which leaves an empty level in YARD's table
 * of contents). Backtick fences become `~~~` fences, as kramdown's own syntax
 * only knows those: a backtick fence renders as inline code. The new fence is
 * one tilde longer than the longest tilde run inside the block, since kramdown
 * closes a `~~~` fence on any line of at least as many tildes.
 * @param content - Markdown page content
 * @returns The converted content
 */
export const toYardMarkdown = (content: string): string => {
  const lines = content.split("\n");

  let index = 0;
  while (index < lines.length) {
    const match = fenceOf(lines[index]);
    if (!match) {
      if (/^#{3,6}\s/.test(lines[index])) {
        lines[index] = lines[index].slice(1);
      }
      index += 1;
      continue;
    }

    const fence: Fence = { char: match[2][0], length: match[2].length };
    let close = index + 1;
    while (close < lines.length && !closesFence(lines[close], fence)) {
      close += 1;
    }
    if (fence.char === "`") {
      toTildeFence(lines, index, close, match);
    }
    index = close + 1;
  }

  return lines.join("\n");
};

/**
 * Rewrites each rendered page for kramdown, in memory before it is written (see {@link toYardMarkdown}).
 */
export const transformRenderedPage: TransformRenderedPageHook = (content) => {
  return toYardMarkdown(content);
};

/** @deprecated Use {@link transformRenderedPage}. Will be removed in a future version. */
export const afterRenderTypeEntitiesHook: RenderTypeEntitiesHook =
  createDeprecatedRenderHook("yard", transformRenderedPage);

/**
 * Switches the run to the flat hierarchy.
 *
 * YARD writes every extra file at the site root as `file.<basename>.html`, so
 * the folders of the `api` and `entity` hierarchies are lost and pages of
 * different kinds collide (the query `user` and the type `User` both become
 * `file.user.html`). The flat hierarchy prefixes each page with its kind
 * (`queries-user.md`, `objects-user.md`) and builds matching links.
 *
 * A warning is logged when another hierarchy was configured. The resolved
 * config cannot tell an explicit `api` from the default, so only a hierarchy
 * other than a plain `api` is reported.
 * @param event - Config build event, whose `data.config` is the resolved configuration
 */
export const afterConfigBuildHook = (event: unknown): void => {
  const { config } = (
    event as {
      data: {
        config: { printTypeOptions?: Record<string, unknown> };
      };
    }
  ).data;

  const hierarchy = config.printTypeOptions?.hierarchy as
    Record<string, Maybe<Record<string, unknown>>> | undefined;
  const [configured] = Object.keys(hierarchy ?? {});
  const isDefault =
    configured === "api" && Object.keys(hierarchy?.api ?? {}).length === 0;
  if (configured && configured !== "flat" && !isDefault) {
    log(
      `The YARD formatter uses the flat hierarchy: printTypeOptions.hierarchy "${configured}" is ignored. YARD writes every page at the site root, where pages of different kinds would share a name.`,
      LogLevel.warn,
    );
  }

  config.printTypeOptions = {
    ...config.printTypeOptions,
    hierarchy: { flat: {} },
  };
};

/**
 * Creates a YARD formatter.
 * @param _meta - Unused metadata parameter
 * @returns A complete {@link RewritingFormatter} implementation for YARD output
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
    formatMDXTitle,
  };
};

const SECTION_ORDER = [
  "Queries",
  "Mutations",
  "Subscriptions",
  "Objects",
  "Interfaces",
  "Unions",
  "Inputs",
  "Enums",
  "Scalars",
  "Directives",
] as const;

/**
 * Returns the index section of a page.
 *
 * In the flat hierarchy, which this preset always uses, every page has the
 * category `schema`, and the kind is the file name prefix
 * (`queries-search.md`), as the renderer writes it.
 * @param category - Category of the page, as given by the renderer
 * @param filePath - Path of the page
 * @returns The section title, such as `Queries`
 */
export const pageSection = (category: string, filePath: string): string => {
  if ((SECTION_ORDER as readonly string[]).includes(category)) {
    return category;
  }
  const base = yardPageName(filePath).slice("file.".length);
  const section = SECTION_ORDER.find((title) => {
    return base.startsWith(`${title.toLowerCase()}-`);
  });
  return section ?? category;
};

/**
 * Writes `index.md`, the entry page listing every generated page.
 * @param event - Hook event with `changelogPage`, `outputDir`, `pages` and `outputAdapter`
 */
export const afterRenderFilesHook: RenderFilesHook = async (
  event,
): Promise<void> => {
  const { changelogPage, outputDir, pages, outputAdapter } = (
    event as {
      data: {
        changelogPage?: string;
        outputDir: string;
        pages: unknown[];
        outputAdapter?: OutputAdapter;
      };
    }
  ).data;

  const allPages = pages
    .flat()
    .filter((p): p is { category: string; filePath: string; name: string } => {
      return p !== null && typeof p === "object";
    });

  const grouped = new Map<string, { filePath: string; name: string }[]>();
  for (const { category: pageCategory, filePath, name } of allPages) {
    const category = pageSection(pageCategory, filePath);
    grouped.set(category, [
      ...(grouped.get(category) ?? []),
      { filePath, name },
    ]);
  }

  const known: string[] = SECTION_ORDER.filter((category) => {
    return grouped.has(category);
  });
  const unknown = [...grouped.keys()]
    .filter((category) => {
      return !known.includes(category);
    })
    .sort((a, b) => {
      return a.localeCompare(b);
    });

  const lines: string[] = [
    "<!--",
    "# @title GraphQL API Reference",
    "-->",
    "",
    "# GraphQL API Reference",
    "",
  ];
  for (const category of [...known, ...unknown]) {
    lines.push(`## ${category}`, "");
    const entries = [...grouped.get(category)!].sort((a, b) => {
      return a.name.localeCompare(b.name);
    });
    for (const { filePath, name } of entries) {
      lines.push(`- [\`${name}\`](${yardPageName(filePath)})`);
    }
    lines.push("");
  }

  if (changelogPage !== undefined) {
    lines.push(`[Changelog](${yardPageName(changelogPage)})`, "");
  }

  await writeOutput(
    join(outputDir, "index.md"),
    lines.join(MARKDOWN_EOL),
    outputAdapter,
  );
};
