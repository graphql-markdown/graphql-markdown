/**
 * Changelog page generation: renders the page from the loaded entries and
 * hands it to the caller's writer. Core only wires this into the generation
 * run.
 *
 * @packageDocumentation
 */
import type {
  EntityLinkResolver,
  Formatter,
  FrontMatterOptions,
  Maybe,
} from "@graphql-markdown/types";

import { warnChangelogFailure } from "./entries.ts";
import { loadChangelogModule, type ChangelogEntryLike } from "./loader.ts";

/** Output file name of the generated changelog page (without extension). */
export const CHANGELOG_PAGE_NAME = "changelog";

/**
 * Options for {@link writeChangelogPage}.
 */
interface WriteChangelogPageOptions {
  /** The entries returned by {@link loadChangelogEntries} */
  entries: ChangelogEntryLike[];
  /** The active formatter, when any */
  formatter: Partial<Formatter> | undefined;
  /** The configured front matter option (`false` disables front matter) */
  frontMatter: Maybe<FrontMatterOptions>;
  /**
   * Writes the final page content to the output destination. Supplied by the
   * caller so the changelog page goes through the same write pipeline as type
   * pages (prettify, `transformRenderedPage` hook, adapter write).
   */
  writePage: (content: string) => Promise<void>;
  /**
   * Links the types and directives named in change messages to their
   * documentation page. Absent when the printer's link options are not
   * available.
   */
  resolveLink?: EntityLinkResolver;
}

/**
 * Renders the changelog page from the given entries and writes it.
 *
 * The page carries front matter (title, sidebar_label) formatted through the
 * active formatter — like type pages, skipped when front matter is disabled
 * or the formatter cannot format it — and is written through the
 * caller-supplied `writePage`, which routes it through the shared write
 * pipeline (prettify, `transformRenderedPage` hook, adapter write). A failure
 * is logged as a warning and never fails the generation.
 *
 * @param options - The changelog page options
 * @returns `true` when the page was written, `false` when it was not
 *
 * @internal
 */
export const writeChangelogPage = async ({
  entries,
  formatter,
  frontMatter,
  writePage,
  resolveLink,
}: WriteChangelogPageOptions): Promise<boolean> => {
  const changelogModule = await loadChangelogModule();
  if (!changelogModule) {
    return false;
  }

  try {
    const content = changelogModule.renderChangelogPage(entries, {
      formatter,
      frontMatter,
      resolveLink,
    });

    await writePage(content);
    return true;
  } catch (error: unknown) {
    warnChangelogFailure(error);
    return false;
  }
};
