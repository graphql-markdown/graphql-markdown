/**
 * Schema changelog for GraphQL-Markdown.
 *
 * Builds a "what changed in the API" history from **git** (SDL schema files
 * committed to the repository) or from **snapshots** (one JSON file per
 * entry, for remote schemas), and renders it as an MDX page. Revisions are
 * compared through the configured diff module's `compareSchemas`; when the
 * module has none, the plain `@graphql-markdown/diff` comparison is used.
 *
 * @module \@graphql-markdown/changelog
 */

import { log, LogLevel } from "@graphql-markdown/logger";
import type {
  ChangelogConfig,
  ChangelogDiffModule,
  ChangelogResult,
  GraphQLSchema,
} from "@graphql-markdown/types";

import { loadGitDiffModule } from "./git-diff.ts";
import {
  MAX_SNAPSHOT_ENTRIES,
  readSnapshotEntries,
} from "./snapshot/source.ts";
import { resolveSnapshotDir } from "./snapshot/dir.ts";
import type { ChangelogEntry, ChangelogRuntimeOptions } from "./types.ts";

export {
  buildBadgeIndexFromWindow,
  buildChangeBadgeIndex,
  selectBadgeWindow,
} from "./badges.ts";
export type {
  BadgeWindow,
  BadgeWindowOptions,
  BadgeWindowReason,
} from "./badges.ts";
export { parseChangelogConfig } from "./config.ts";
export { renderChangelogPage } from "./page.ts";
export type { ChangelogPageOptions } from "./page.ts";
export { MAX_MESSAGE_LENGTH, renderChangelog } from "./render.ts";
export {
  assertSnapshotDirInside,
  defaultSnapshotDir,
  isWithinDirectory,
  resolveSnapshotDir,
} from "./snapshot/dir.ts";
export {
  DEFAULT_SNAPSHOT_DIR,
  MAX_SNAPSHOT_ENTRIES,
  MAX_SNAPSHOT_FILE_BYTES,
  MAX_SNAPSHOT_SKIPPED_BYTES,
  MAX_SNAPSHOT_TOTAL_BYTES,
  readSnapshotEntries,
  updateSnapshot,
} from "./snapshot/source.ts";
export type {
  ChangelogEntry,
  ChangelogRuntimeOptions,
  CompareSchemasFn,
  SnapshotEntryFile,
} from "./types.ts";
export type { ChangelogConfig, ChangelogResult } from "@graphql-markdown/types";

/**
 * Maximum number of committed history entries kept in the changelog.
 * Beyond this bound the newest entries win and a log line reports the
 * truncation.
 */
export const MAX_CHANGELOG_ENTRIES: number = 100;

/**
 * Warns about the git-only options (`since`, `labels`) set with the snapshot
 * source, rather than silently ignoring them. (`changelog.diff` is not
 * git-only: it configures the comparison `updateSnapshot` records snapshot
 * entries with.)
 *
 * @param config - The normalized changelog configuration.
 */
const warnGitOnlyOptions = (config: ChangelogConfig): void => {
  const gitOnlyOptions: string[] = [];
  if (config.since !== undefined) {
    gitOnlyOptions.push('"since"');
  }
  if (config.labels !== undefined) {
    gitOnlyOptions.push('"labels"');
  }
  if (gitOnlyOptions.length === 0) {
    return;
  }
  const plural = gitOnlyOptions.length > 1;
  log(
    `The changelog option${plural ? "s" : ""} ${gitOnlyOptions.join(" and ")} only apply to the "git" source and ${plural ? "are" : "is"} ignored for "source: snapshot".`,
    LogLevel.warn,
  );
};

/**
 * Generates the changelog entries for a schema, with the release information.
 *
 * - `source: "git"` (default): entries are built from the commits touching
 *   `schemaPaths` by `@graphql-markdown/git-diff`,
 *   loaded on demand, plus an "Unreleased" entry when the working tree differs
 *   from HEAD.
 * - `source: "snapshot"`: entries are read from the snapshot directory
 *   (`changelog.file`, default `.graphql-markdown/changelog/`, or
 *   `.graphql-markdown/changelog-<id>/` for a non-default `runtime.instanceId`), capped at
 *   `runtime.maxEntries` (default `MAX_SNAPSHOT_ENTRIES`, the newest entries
 *   win); recording a new entry is done separately with `updateSnapshot`.
 *   The git-only options `since` and `labels` are ignored with a warning.
 *
 * @param config - The normalized changelog configuration
 * @param schema - The current schema (the working-tree schema for the git
 *   source)
 * @param schemaLocation - The configured schema location (one location or a
 *   list): the git source reads the files it selects, globs and `!`
 *   exclusions included, and skips URLs with a warning (git source only)
 * @param tmpDir - The tool cache directory holding the history cache (git
 *   source only)
 * @param diffModule - The configured diff module, when any; defaults to the
 *   plain `@graphql-markdown/diff` comparison
 * @param runtime - Runtime options (`cwd`, `maxEntries`, `isDefaultTmpDir`,
 *   `trusted`, `instanceId`)
 * @returns A promise resolving to the entries, newest first
 */
export const generateChangelogResult = async (
  config: ChangelogConfig,
  schema: GraphQLSchema,
  schemaLocation: unknown,
  tmpDir: string,
  diffModule?: ChangelogDiffModule | null,
  runtime: ChangelogRuntimeOptions = {},
): Promise<ChangelogResult> => {
  const cwd = runtime.cwd ?? process.cwd();

  if ((config.source ?? "git") === "snapshot") {
    warnGitOnlyOptions(config);
    const dir = await resolveSnapshotDir(
      config,
      cwd,
      runtime.trusted === true,
      runtime.instanceId,
    );
    return {
      entries: await readSnapshotEntries(
        dir,
        runtime.maxEntries ?? MAX_SNAPSHOT_ENTRIES,
      ),
      hasTags: false,
      source: "snapshot",
    };
  }

  const { getGitHistory } = await loadGitDiffModule();
  const git = await getGitHistory({
    schema,
    schemaLocation,
    tmpDir,
    since: config.since,
    labels: config.labels,
    compare: diffModule?.compareSchemas,
    compareModule: config.diff,
    cwd,
    maxEntries: runtime.maxEntries ?? MAX_CHANGELOG_ENTRIES,
    isDefaultTmpDir: runtime.isDefaultTmpDir ?? false,
  });
  return {
    entries: git.entries,
    ...(git.latestRelease === undefined
      ? {}
      : { latestRelease: git.latestRelease }),
    hasTags: git.hasTags,
    source: "git",
  };
};

/**
 * Generates the changelog entries for a schema (see
 * {@link generateChangelogResult}).
 *
 * @param config - The normalized changelog configuration
 * @param schema - The current schema
 * @param schemaLocation - The configured schema location
 * @param tmpDir - The tool cache directory
 * @param diffModule - The configured diff module, when any
 * @param runtime - Runtime options
 * @returns A promise resolving to the entries, newest first
 */
export const generateChangelog = async (
  config: ChangelogConfig,
  schema: GraphQLSchema,
  schemaLocation: unknown,
  tmpDir: string,
  diffModule?: ChangelogDiffModule | null,
  runtime: ChangelogRuntimeOptions = {},
): Promise<ChangelogEntry[]> => {
  return (
    await generateChangelogResult(
      config,
      schema,
      schemaLocation,
      tmpDir,
      diffModule,
      runtime,
    )
  ).entries;
};
