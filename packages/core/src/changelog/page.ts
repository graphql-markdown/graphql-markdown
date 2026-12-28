/**
 * Changelog page generation: renders the page from the loaded entries and
 * hands it to the caller's writer. Core only wires this into the generation
 * run.
 *
 * @packageDocumentation
 */
import type {
  ChangelogConfig,
  ChangelogEntry,
  EntityLinkResolver,
  Formatter,
  FrontMatterOptions,
  Maybe,
} from "@graphql-markdown/types";

import { badgeWindowOptions, normalizeBadgesSettings } from "./badges.ts";
import { warnChangelogFailure, type ChangelogReleaseInfo } from "./entries.ts";
import { loadChangelogModule } from "./loader.ts";

/**
 * Output file name of the generated changelog page (without extension). It does
 * not clash with a project's own `CHANGELOG.md`, also on case-insensitive disks.
 */
export const CHANGELOG_PAGE_NAME = "SCHEMA_CHANGELOG";

/**
 * Options for {@link writeChangelogPage}.
 */
interface WriteChangelogPageOptions {
  /** The entries returned by {@link loadChangelogEntries} */
  entries: ChangelogEntry[];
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
  /**
   * Whether the change badges are actually shown on the type pages (the
   * badge lookup is defined): the page marks entries only then.
   */
  badgesShown?: boolean;
  /** The changelog configuration: its `badges` setting marks the badged entries */
  config?: ChangelogConfig;
  /** The release information of the entries, for `latest: "release"` */
  releaseInfo?: ChangelogReleaseInfo;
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
  config,
  releaseInfo,
  badgesShown = false,
}: WriteChangelogPageOptions): Promise<boolean> => {
  const changelogModule = await loadChangelogModule();
  if (!changelogModule) {
    return false;
  }

  try {
    const settings = badgesShown
      ? normalizeBadgesSettings(config?.badges)
      : undefined;
    const content = changelogModule.renderChangelogPage(entries, {
      formatter,
      frontMatter,
      resolveLink,
      ...(settings === undefined
        ? {}
        : { badges: badgeWindowOptions(settings, releaseInfo) }),
    });

    await writePage(content);
    return true;
  } catch (error: unknown) {
    warnChangelogFailure(error);
    return false;
  }
};
