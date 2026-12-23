/**
 * Git source for the changelog: builds entries from the commits touching the
 * schema files.
 *
 * For each revision the schema files are enumerated by walking the git tree
 * (isomorphic-git `readTree`) and each blob is read with `readBlob` into a
 * per-revision scratch directory, then loaded with `GraphQLFileLoader`.
 * Unlike `git archive`, this ignores `.gitattributes` `export-ignore`, which
 * would otherwise exclude a marked schema file from every revision.
 * Consecutive revisions are diffed with the configured diff module's
 * `compareSchemas`. The committed history is cached in `tmpDir`, keyed by
 * repository root + HEAD sha + config hash (which includes a hash of the tag
 * list, so tag changes invalidate it); the "Unreleased" entry (HEAD vs the
 * working tree) is computed on every run and never cached.
 *
 * @module
 */

import { tmpdir } from "node:os";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

import { log, LogLevel } from "@graphql-markdown/logger";
import type { ChangelogConfig, GraphQLSchema } from "@graphql-markdown/types";
import { ensureSafeDir } from "@graphql-markdown/utils";

import {
  CACHE_DIR_NAME,
  getCacheFilePath,
  hashConfig,
  hashDiffModule,
  pruneCache,
  readCache,
  writeCache,
} from "./cache.ts";
import {
  findRepoRoot,
  isShallowClone,
  resolveCommitRef,
  resolveHead,
} from "./adapter.ts";
import { assertSchemaFilesAtHead } from "./extract.ts";
import { listSchemaCommits, type SchemaCommits } from "./log.ts";
import { computeReleaseInfo } from "./releases.ts";
import { loadLastValidSchema, loadRevision } from "./revision.ts";
import { computeLabel, hashTagRefs, listTagsByCommit } from "./tags.ts";
import { emptySchema } from "../schema/loader.ts";
import { isUpwardRelative } from "../paths.ts";
import { createSchemaMatcher, NEGATION_PREFIX } from "../schema/matcher.ts";
import type {
  ChangelogEntry,
  CompareSchemasFn,
  GitCommit,
  GitContext,
} from "../types.ts";

/**
 * Maximum number of committed history entries kept in the changelog.
 * Beyond this bound the newest entries win and a log line reports the
 * truncation.
 */
export const MAX_CHANGELOG_ENTRIES: number = 100;

/** Label of the working-tree entry diffed against HEAD. */
export const UNRELEASED_LABEL: string = "Unreleased";

/**
 * Resolves the repository root from a directory inside it.
 *
 * @param cwd - The directory to resolve from
 * @returns A promise resolving to the absolute repository root path
 * @throws Error when `cwd` is not inside a git repository. The message
 *   never includes the absolute `cwd` path.
 */
const getRepoRoot = async (cwd: string): Promise<string> => {
  return findRepoRoot(cwd);
};

/**
 * Checks whether the repository is a shallow clone, and warns once with the
 * fix when it is: a shallow history produces an incomplete changelog.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving once the check (and optional warning) ran
 */
const warnIfShallowClone = async (repoRoot: string): Promise<void> => {
  if (await isShallowClone(repoRoot)) {
    log(
      "The git repository is a shallow clone, so the changelog may be incomplete. Fetch the full history (e.g. set fetch-depth: 0 in CI) to include all changes.",
      LogLevel.warn,
    );
  }
};

/**
 * Validates the `since` option and resolves it to a commit sha. Only refs
 * (tags, branches, commit shas) are accepted: a date is not a ref and
 * throws, per the option contract.
 *
 * @param repoRoot - The repository root
 * @param since - The user-declared `since` value
 * @returns A promise resolving to the commit sha `since` points at
 * @throws Error when `since` is not a valid ref
 */
const validateSinceRef = async (
  repoRoot: string,
  since: string,
): Promise<string> => {
  try {
    return await resolveCommitRef(repoRoot, since);
  } catch (error: unknown) {
    throw new Error(
      `Invalid "changelog.since" ref "${since}": expected a tag or a commit sha (dates are not supported).`,
      { cause: error },
    );
  }
};

/** A URL reduced to its origin: it may embed credentials or secret query params. */
const redactUrl = (url: string): string => {
  try {
    return new URL(url).origin;
  } catch {
    return "<invalid URL>";
  }
};

/**
 * Maps a schema location to a repository-relative path.
 *
 * @param repoRoot - The repository root
 * @param cwd - The directory the location is relative to
 * @param location - The location, without any exclusion prefix
 * @returns The path with posix separators, or `undefined` when it is outside
 *   the repository
 * @throws Error on a URL
 */
const toRepoPath = (
  repoRoot: string,
  cwd: string,
  location: string,
): string | undefined => {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(location)) {
    throw new Error(
      `The "git" changelog source only supports schema files committed to the repository, got the URL "${redactUrl(location)}". Use "source: snapshot" for remote schemas.`,
    );
  }
  const rel = relative(repoRoot, resolve(cwd, location));
  // Only a real ".." segment escapes the repository: a name merely
  // starting with two dots (e.g. a directory named "..config") is inside.
  if (isUpwardRelative(rel) || isAbsolute(rel)) {
    return undefined;
  }
  // Git pathspecs use posix separators on every platform.
  return rel.split(sep).join("/");
};

/**
 * Maps user-declared schema paths to repository-relative paths for git
 * commands. URLs and paths outside the repository throw: the git source only
 * supports SDL files committed to the repository.
 *
 * @param repoRoot - The repository root
 * @param cwd - The directory the user paths are relative to
 * @param schemaPaths - The user-declared schema paths (globs allowed)
 * @returns The repository-relative paths, with posix separators
 * @throws Error on a URL schema or a path outside the repository
 */
const resolveRepoPaths = (
  repoRoot: string,
  cwd: string,
  schemaPaths: string[],
): string[] => {
  if (schemaPaths.length === 0) {
    throw new Error(
      'The "git" changelog source requires at least one schema path. Use "source: snapshot" for remote or generated schemas.',
    );
  }
  return schemaPaths.flatMap((schemaPath) => {
    const excluded = schemaPath.startsWith(NEGATION_PREFIX);
    const location = excluded
      ? schemaPath.slice(NEGATION_PREFIX.length)
      : schemaPath;
    const rel = toRepoPath(repoRoot, cwd, location);
    if (rel !== undefined) {
      return [excluded ? `${NEGATION_PREFIX}${rel}` : rel];
    }
    // An exclusion outside the repository removes nothing from it.
    if (excluded) {
      return [];
    }
    throw new Error(
      `The schema path "${schemaPath}" is outside the git repository. The "git" changelog source requires schema files committed to the repository; use "source: snapshot" otherwise.`,
    );
  });
};

/**
 * Completes an entry with its optional fields, which are left out when unset.
 *
 * @param entry - The entry without its optional fields
 * @param options - Whether it is the initial entry, and its release
 * @returns The changelog entry
 */
const toEntry = (
  entry: Pick<ChangelogEntry, "changes" | "date" | "label" | "ref">,
  { initial, release }: { initial: boolean; release: string | undefined },
): ChangelogEntry => {
  const { changes, ...identity } = entry;
  return {
    ...identity,
    ...(release === undefined ? {} : { release }),
    changes,
    ...(initial ? { initial } : {}),
  };
};

/**
 * Diffs every listed commit against the previous schema revision and builds
 * the committed history entries, newest first.
 *
 * The baseline of the oldest entry is the schema where the walk stopped (the
 * `since` range bound, or the first commit beyond the entry bound), or an
 * empty schema when the listed commit is the first schema revision ever.
 *
 * Schemas are loaded and diffed pairwise, oldest revision first: only the
 * previous schema and the current one are held in memory at any time (two
 * schemas at peak instead of one per revision). Entries are collected oldest
 * first and reversed once at the end.
 *
 * A revision that cannot be loaded gets no entry: the next one is compared
 * with the last revision that loaded. When the baseline itself cannot be
 * loaded, the oldest loadable revision becomes the baseline.
 *
 * @param ctx - The git context
 * @param history - The commits to build entries from, with their baseline
 * @param releaseByCommit - The release (tag name) of each commit, when tagged
 * @returns A promise resolving to the entries, newest first
 */
const computeCommittedEntries = async (
  ctx: GitContext,
  history: SchemaCommits,
  releaseByCommit: Map<string, string>,
): Promise<ChangelogEntry[]> => {
  const { commits: entryCommits, baselineSha } = history;
  if (entryCommits.length === 0) {
    return [];
  }

  // One batched tag listing for all entries.
  const tagsByCommit = await listTagsByCommit(ctx.repoRoot);

  // Walk the revisions oldest first, diffing each against the previous one.
  // The previous schema is discarded as soon as the next one is loaded, so
  // at most two schemas are held in memory regardless of the history length.
  const entries: ChangelogEntry[] = [];
  // Without a baseline, the oldest entry is compared against an empty
  // schema and is marked as the initial one.
  let previousSchema: GraphQLSchema | undefined =
    baselineSha !== undefined
      ? await loadRevision(ctx, baselineSha)
      : emptySchema();
  let initial = baselineSha === undefined;
  for (let index = entryCommits.length - 1; index >= 0; index--) {
    const commit = entryCommits[index] as GitCommit;
    const currentSchema = await loadRevision(ctx, commit.sha);
    if (currentSchema === undefined) {
      continue;
    }
    if (previousSchema === undefined) {
      previousSchema = currentSchema;
      continue;
    }
    const changes = await ctx.compare(
      previousSchema,
      currentSchema,
      ctx.compareOptions,
    );
    const entry = toEntry(
      {
        ref: commit.sha,
        date: commit.date,
        label: computeLabel(ctx, commit, tagsByCommit),
        changes,
      },
      { initial, release: releaseByCommit.get(commit.sha) },
    );
    // A file change without a schema change (comments, formatting) is only
    // worth an entry when it is the initial or a tagged revision.
    if (changes.length > 0 || initial || tagsByCommit.has(commit.sha)) {
      entries.push(entry);
    }
    initial = false;
    previousSchema = currentSchema;
  }
  // Entries were collected oldest first; the output is newest first.
  entries.reverse();
  return entries;
};

/**
 * Lists the revisions of the history, newest first, with its baseline.
 *
 * @param ctx - The git context
 * @returns A promise resolving to the commit shas
 */
const listRevisions = async (ctx: GitContext): Promise<string[]> => {
  const { commits, baselineSha } = await listSchemaCommits(
    ctx.repoRoot,
    ctx.schemaPaths,
    ctx.maxEntries,
    ctx.sinceSha,
  );
  const shas = commits.map((commit) => {
    return commit.sha;
  });
  return baselineSha === undefined ? shas : [...shas, baselineSha];
};

/**
 * Options for {@link getGitSourceEntries}.
 */
export interface GitSourceOptions {
  /** The normalized changelog configuration. */
  config: ChangelogConfig;
  /** The current (working-tree) schema. */
  schema: GraphQLSchema;
  /** The schema file paths, relative to `cwd`. */
  schemaPaths: string[];
  /** The tool cache directory. */
  tmpDir: string;
  /** The diff module's `compareSchemas` (already resolved, with the plain `@graphql-markdown/diff` fallback applied by the caller). */
  compare: CompareSchemasFn;
  /** Options forwarded to `compare`. */
  compareOptions: Record<string, unknown> | undefined;
  /** The directory git commands run from. */
  cwd: string;
  /** The maximum number of committed entries. */
  maxEntries: number;
  /** Whether `tmpDir` is the default cache folder chosen by core; when true, the cache directory is validated with `ensureSafeDir` from `@graphql-markdown/utils` before being read or written. */
  isDefaultTmpDir?: boolean;
}

/**
 * The git source result: the entries plus the release information needed to
 * tell "no tags" from "tags, but none on a changelog entry".
 */
export interface GitSourceResult {
  /** The changelog entries, newest first. */
  entries: ChangelogEntry[];
  /** The newest tag reachable from HEAD, when any. */
  latestRelease: string | undefined;
  /** Whether at least one tag is reachable from HEAD. */
  hasTags: boolean;
}

/**
 * Reference files to delete when the cache directory had to be tightened. The
 * history cache files are named by key (`history-<hash>.json`), so none is
 * listed: a tightened directory is a cache miss and the atomic write replaces
 * its content; only the atomic-write leftovers (`.tmp`) are cleared.
 */
const CACHE_REFERENCE_FILES: readonly string[] = [];

/** Warning logged when the changelog cache directory cannot be trusted. */
const UNSAFE_CACHE_DIR_WARNING: string =
  "The changelog cache folder is not used, so the git history is recomputed on every run";

/**
 * Builds the changelog entries from the git history of the schema files.
 *
 * The committed history is cached in `<tmpDir>/changelog/`, keyed by
 * repository root + HEAD sha + config hash (including a hash of the tag
 * list, so adding, removing, or moving a tag invalidates it): an unchanged
 * repository costs one schema load of HEAD (for the Unreleased entry)
 * instead of a full history walk. The cache directory is validated with `ensureSafeDir`
 * (`@graphql-markdown/utils`) when `tmpDir` is the default cache folder, and pruned to
 * the most recent cache files on every run. The "Unreleased" entry — the
 * diff of HEAD against the current working-tree schema — is computed on
 * every run and never cached; it is omitted when the working tree
 * introduces no change.
 *
 * @remarks
 * The Unreleased entry compares HEAD (loaded with GraphQLFileLoader)
 * against the working schema (loaded with configured loaders). Schemas
 * using custom loaders or transforms may produce spurious changes in this
 * entry.
 *
 * @param options - The git source options (see {@link GitSourceOptions})
 * @returns A promise resolving to the entries, newest first, with the latest
 *   reachable release and whether any tag is reachable
 */
export const getGitSource = async (
  options: GitSourceOptions,
): Promise<GitSourceResult> => {
  const {
    config,
    schema,
    schemaPaths,
    tmpDir,
    compare,
    compareOptions,
    cwd,
    maxEntries,
    isDefaultTmpDir = false,
  } = options;
  const repoRoot = await getRepoRoot(cwd);
  await warnIfShallowClone(repoRoot);
  const resolvedPaths = resolveRepoPaths(repoRoot, cwd, schemaPaths);
  const sinceSha =
    config.since === undefined
      ? undefined
      : await validateSinceRef(repoRoot, config.since);
  const headSha = await resolveHead(repoRoot);
  const matcher = createSchemaMatcher(resolvedPaths);
  await assertSchemaFilesAtHead(repoRoot, resolvedPaths, matcher);

  const cacheDir = join(tmpDir, CACHE_DIR_NAME);
  await mkdir(cacheDir, { recursive: true });
  // Cache poisoning protection: validate the cache directory before reading
  // or writing it. "safe" allows reads and writes, "tightened" distrusts the
  // existing content (cache miss) but allows writes, "unsafe" allows neither.
  const { safety: dirSafety, reason } = await ensureSafeDir(
    cacheDir,
    isDefaultTmpDir,
    { referenceFiles: CACHE_REFERENCE_FILES },
  );
  if (dirSafety === "unsafe") {
    log(`${UNSAFE_CACHE_DIR_WARNING} (${reason}).`, LogLevel.warn);
  }
  // An unsafe cache directory is neither read, written nor pruned, and the
  // per-revision scratch directory (where schema blobs are extracted and loaded
  // back) moves out of it, so another user cannot tamper with them.
  const workDir = await mkdtemp(
    join(dirSafety === "unsafe" ? tmpdir() : cacheDir, "work-"),
  );

  try {
    const labels = config.labels ?? "tags";
    // Labels come from tags: hash the tag list into the cache key so adding,
    // removing, or moving a tag (even at an unchanged HEAD) invalidates the
    // cached history and relabels the entries.
    const tagsHash = await hashTagRefs(repoRoot);
    const configHash = hashConfig({
      repoRoot,
      sinceSha,
      labels,
      schemaPaths: resolvedPaths,
      maxEntries,
      diff: config.diff,
      tagsHash,
      diffModuleHash: await hashDiffModule(cwd, config.diff),
    });
    const cacheFile = getCacheFilePath(cacheDir, repoRoot, headSha, configHash);

    const ctx: GitContext = {
      repoRoot,
      schemaPaths: resolvedPaths,
      matcher,
      sinceSha,
      labels,
      maxEntries,
      workDir,
      compare,
      compareOptions,
    };

    const cached =
      dirSafety === "safe"
        ? await readCache(cacheFile, headSha, configHash)
        : undefined;
    let entries: ChangelogEntry[] = cached?.entries ?? [];
    let latestRelease = cached?.latestRelease;
    let hasTags = cached?.hasTags ?? false;
    if (cached === undefined) {
      const releaseInfo = await computeReleaseInfo(repoRoot);
      ({ latestRelease, hasTags } = releaseInfo);
      const history = await listSchemaCommits(
        ctx.repoRoot,
        ctx.matcher,
        ctx.maxEntries,
        ctx.sinceSha,
      );
      if (history.truncated) {
        log(
          `The changelog history is truncated to the newest ${maxEntries} entries.`,
          LogLevel.info,
        );
      }
      entries = await computeCommittedEntries(
        ctx,
        history,
        releaseInfo.releaseByCommit,
      );
      if (dirSafety !== "unsafe") {
        await writeCache(cacheFile, headSha, configHash, {
          entries,
          latestRelease,
          hasTags,
        });
      }
    }

    // The Unreleased entry is never cached: it diffs HEAD against the
    // current working-tree schema on every run. HEAD is loaded with
    // GraphQLFileLoader while the working schema comes from the caller's
    // configured loaders, so custom loaders or transforms can produce
    // spurious changes here (see the @remarks of getGitSourceEntries).
    const headSchema = await loadLastValidSchema(ctx, async () => {
      return listRevisions(ctx);
    });
    const unreleasedChanges =
      headSchema === undefined
        ? []
        : await compare(headSchema, schema, compareOptions);
    if (unreleasedChanges.length > 0) {
      entries = [
        {
          ref: "HEAD",
          date: new Date().toISOString(),
          label: UNRELEASED_LABEL,
          changes: unreleasedChanges,
        },
        ...entries,
      ];
    }
    return { entries, latestRelease, hasTags };
  } finally {
    await rm(workDir, { recursive: true, force: true });
    // Bound the cache growth and clean up scratch dirs of crashed runs.
    if (dirSafety !== "unsafe") {
      await pruneCache(cacheDir);
    }
  }
};

/**
 * Builds the changelog entries from the git history of the schema files.
 * See {@link getGitSource}, which also returns the release information.
 *
 * @param options - The git source options (see {@link GitSourceOptions})
 * @returns A promise resolving to the entries, newest first
 */
export const getGitSourceEntries = async (
  options: GitSourceOptions,
): Promise<ChangelogEntry[]> => {
  return (await getGitSource(options)).entries;
};
