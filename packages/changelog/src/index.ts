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

import { realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";

import { compareSchemas as defaultCompareSchemas } from "@graphql-markdown/diff";
import { log, LogLevel } from "@graphql-markdown/logger";
import type {
  ChangelogConfig,
  DiffModule,
  GraphQLSchema,
} from "@graphql-markdown/types";

import { MAX_CHANGELOG_ENTRIES, getGitSourceEntries } from "./git.ts";
import { MAX_SNAPSHOT_ENTRIES, readSnapshotEntries } from "./snapshot.ts";
import { defaultSnapshotDir } from "./snapshot-dir.ts";
import { schemaLocationToPaths } from "./schema-location.ts";
import { isUpwardRelative } from "./types.ts";
import type {
  ChangelogEntry,
  ChangelogRuntimeOptions,
  CompareSchemasFn,
} from "./types.ts";

export {
  MAX_CHANGELOG_ENTRIES,
  UNRELEASED_LABEL,
  getGitSourceEntries,
} from "./git.ts";
export { parseChangelogConfig } from "./config.ts";
export { renderChangelogPage } from "./page.ts";
export type { ChangelogPageOptions } from "./page.ts";
export { MAX_MESSAGE_LENGTH, renderChangelog } from "./render.ts";
export { defaultSnapshotDir } from "./snapshot-dir.ts";
export {
  DEFAULT_SNAPSHOT_DIR,
  MAX_SNAPSHOT_ENTRIES,
  MAX_SNAPSHOT_FILE_BYTES,
  readSnapshotEntries,
  updateSnapshot,
} from "./snapshot.ts";
export type {
  ChangelogEntry,
  ChangelogRuntimeOptions,
  CompareSchemasFn,
  GitCommit,
  SnapshotEntryFile,
} from "./types.ts";
export type { ChangelogConfig } from "@graphql-markdown/types";

/**
 * Resolves the comparison function for the changelog: the configured diff
 * module's `compareSchemas`, or the plain `@graphql-markdown/diff`
 * comparison (no rules) when the module is absent or has no `compareSchemas`.
 *
 * @param diffModule - The configured diff module, when any
 * @returns The comparison function
 */
const resolveCompare = (
  diffModule: DiffModule | null | undefined,
): CompareSchemasFn => {
  return diffModule?.compareSchemas ?? defaultCompareSchemas;
};

/**
 * Checks whether `candidate` stays inside `root` (the project directory):
 * the relative path from `root` to `candidate` must not escape upwards. A
 * name merely starting with two dots (e.g. a directory named `..config`)
 * stays inside; only a real `..` segment escapes.
 *
 * Exported so entry points that write to the snapshot directory outside
 * `generateChangelog` (the CLI's `changelog update` command) apply the same
 * project-directory guard against untrusted configuration sources.
 *
 * @param root - The project directory (absolute)
 * @param candidate - The path to check (absolute)
 * @returns `true` when `candidate` is `root` itself or inside it
 */
export const isWithinDirectory = (root: string, candidate: string): boolean => {
  const rel = relative(root, candidate);
  return rel === "" || (!isUpwardRelative(rel) && !isAbsolute(rel));
};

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
 * Resolves the real path of a directory, or of its nearest existing ancestor
 * when it does not exist yet (the snapshot directory is created on first
 * update), so symlinks anywhere along the path are followed.
 *
 * @param path - The absolute path to resolve
 * @returns The real path of the path or of its nearest existing ancestor
 */
const realpathOfNearestAncestor = async (path: string): Promise<string> => {
  let current = path;
  for (;;) {
    try {
      return await realpath(current);
    } catch {
      const parent = dirname(current);
      if (parent === current) {
        return current;
      }
      current = parent;
    }
  }
};

/**
 * Asserts that an untrusted snapshot directory stays inside the project: it
 * must not escape lexically (`..` traversal, absolute path) nor through a
 * symlink (its real path, or that of its nearest existing ancestor, must be
 * inside the real path of the project directory).
 *
 * Exported so the CLI's `changelog update` command applies the same guard
 * as `generateChangelog`. Callers skip it for trusted configuration sources.
 *
 * @param cwd - The project directory (absolute)
 * @param dir - The resolved snapshot directory (absolute)
 * @param file - The configured `changelog.file`, used in the error message
 * @throws Error if the directory escapes the project directory
 */
export const assertSnapshotDirInside = async (
  cwd: string,
  dir: string,
  file: string = dir,
): Promise<void> => {
  if (
    !isWithinDirectory(cwd, dir) ||
    !isWithinDirectory(
      await realpathOfNearestAncestor(cwd),
      await realpathOfNearestAncestor(dir),
    )
  ) {
    throw new Error(
      `Invalid "changelog.file" ${JSON.stringify(file)}: the snapshot directory must stay inside the project directory (use a relative path without ".." traversal, and no symlink leaving the project). Absolute paths outside the project are only allowed from a trusted configuration source.`,
    );
  }
};

/**
 * Resolves the snapshot directory, rejecting escapes from untrusted sources.
 *
 * An untrusted configuration source (e.g. a `.graphqlrc.yml` data file) must
 * not point the snapshot directory outside the project: no `..` traversal, no
 * absolute paths escaping the project directory, no symlinks leaving it.
 * Trusted sources (JS config files, `runtime.trusted`) may use any path.
 *
 * @param config - The normalized changelog configuration.
 * @param cwd - The project directory.
 * @param trusted - Whether the configuration source is trusted.
 * @param instanceId - The project instance id, selecting the default directory.
 * @returns A promise resolving to the absolute snapshot directory.
 * @throws Error if an untrusted source points outside the project directory.
 */
const resolveSnapshotDir = async (
  config: ChangelogConfig,
  cwd: string,
  trusted: boolean,
  instanceId?: string,
): Promise<string> => {
  const file = config.file ?? defaultSnapshotDir(instanceId);
  // `resolve` keeps an absolute `changelog.file` as-is.
  const dir = resolve(cwd, file);
  if (!trusted) {
    await assertSnapshotDirInside(cwd, dir, file);
  }
  return dir;
};

/**
 * Generates the changelog entries for a schema.
 *
 * - `source: "git"` (default): entries are built from the commits touching
 *   `schemaPaths` (see `getGitSourceEntries`), plus an "Unreleased" entry
 *   when the working tree differs from HEAD.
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
 *   list), reduced to repository paths for the git source: globs resolve to
 *   their static directory and URLs are skipped, both with a warning (git
 *   source only)
 * @param tmpDir - The tool cache directory holding the history cache (git
 *   source only)
 * @param diffModule - The configured diff module, when any; defaults to the
 *   plain `@graphql-markdown/diff` comparison
 * @param runtime - Runtime options (`cwd`, `maxEntries`, `isDefaultTmpDir`,
 *   `trusted`, `instanceId`)
 * @returns A promise resolving to the entries, newest first
 */
export const generateChangelog = async (
  config: ChangelogConfig,
  schema: GraphQLSchema,
  schemaLocation: unknown,
  tmpDir: string,
  diffModule?: DiffModule | null,
  runtime: ChangelogRuntimeOptions = {},
): Promise<ChangelogEntry[]> => {
  const cwd = runtime.cwd ?? process.cwd();
  const compare = resolveCompare(diffModule);
  const compareOptions = config.diff?.options;

  if ((config.source ?? "git") === "snapshot") {
    warnGitOnlyOptions(config);
    const dir = await resolveSnapshotDir(
      config,
      cwd,
      runtime.trusted === true,
      runtime.instanceId,
    );
    return readSnapshotEntries(dir, runtime.maxEntries ?? MAX_SNAPSHOT_ENTRIES);
  }

  return getGitSourceEntries({
    config,
    schema,
    schemaPaths: schemaLocationToPaths(schemaLocation),
    tmpDir,
    compare,
    compareOptions,
    cwd,
    maxEntries: runtime.maxEntries ?? MAX_CHANGELOG_ENTRIES,
    isDefaultTmpDir: runtime.isDefaultTmpDir ?? false,
  });
};
