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
import { join } from "node:path";

import { log, LogLevel } from "@graphql-markdown/logger";
import type { ChangelogConfig, GraphQLSchema } from "@graphql-markdown/types";
import { ensureSafeDir } from "@graphql-markdown/utils";

import {
  CACHE_DIR_NAME,
  WORK_DIR_PREFIX,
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
import { computeCommittedEntries, type CommittedEntries } from "./entries.ts";
import { walkSchemaCommits, WALK_BOUND } from "./log.ts";
import { computeReleaseInfo } from "./releases.ts";
import { loadLastValidSchema } from "./revision.ts";
import { hashTagRefs } from "./tags.ts";
import { createSchemaMatcher } from "../schema/matcher.ts";
import { resolveRepoPaths } from "../schema/repo-paths.ts";
import type { ChangelogEntry, CompareSchemasFn, GitContext } from "../types.ts";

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
 * Tells what may be done with the cache of the committed history. A shallow
 * history is never cached: fetching the missing commits keeps `HEAD`, so the
 * cached history would still be served.
 *
 * @param dirSafety - The safety of the cache directory
 * @param shallow - Whether the repository is a shallow clone
 * @returns Whether the cache may be read and written
 */
const cacheAccessOf = (
  dirSafety: Awaited<ReturnType<typeof ensureSafeDir>>["safety"],
  shallow: boolean,
): { readable: boolean; writable: boolean } => {
  return {
    readable: dirSafety === "safe" && !shallow,
    writable: dirSafety !== "unsafe" && !shallow,
  };
};

/**
 * Checks whether the repository is a shallow clone, and warns once with the
 * fix when it is: a shallow history produces an incomplete changelog.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving once the check (and optional warning) ran
 * @returns A promise resolving to `true` for a shallow clone
 */
const warnIfShallowClone = async (repoRoot: string): Promise<boolean> => {
  const shallow = await isShallowClone(repoRoot);
  if (shallow) {
    log(
      "The git repository is a shallow clone, so the changelog may be incomplete. Fetch the full history (e.g. set fetch-depth: 0 in CI) to include all changes.",
      LogLevel.warn,
    );
  }
  return shallow;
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

/**
 * Lists the revisions of the history, newest first, with its baseline.
 *
 * @param ctx - The git context
 * @returns A generator of the commit shas
 */
const listRevisions = async function* (
  ctx: GitContext,
): AsyncGenerator<string> {
  const walk = walkSchemaCommits(ctx.repoRoot, ctx.matcher, ctx.sinceSha);
  let step = await walk.next();
  while (step.done !== true) {
    yield step.value.sha;
    step = await walk.next();
  }
  if (step.value.baselineSha !== undefined) {
    yield step.value.baselineSha;
  }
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
 * Logs what left older history out of the entries.
 *
 * @param truncatedBy - The entry cap or the walk bound, when either did
 * @param maxEntries - The entry cap
 */
const logTruncation = (
  truncatedBy: CommittedEntries["truncatedBy"],
  maxEntries: number,
): void => {
  if (truncatedBy === "entries") {
    log(
      `The changelog history is truncated to the newest ${maxEntries} entries.`,
      LogLevel.info,
    );
  }
  if (truncatedBy === "commits") {
    log(
      `The changelog history is truncated: only the newest ${WALK_BOUND} commits of the main line are read.`,
      LogLevel.info,
    );
  }
};

/** Where the committed history is cached, and what may be done with it. */
interface CacheAccess {
  cacheFile: string;
  headSha: string;
  configHash: string;
  readable: boolean;
  writable: boolean;
}

/**
 * Reads the committed history from the cache, or computes and caches it.
 *
 * @param ctx - The git context
 * @param cache - The cache file and its access
 * @returns A promise resolving to the history
 */
const loadHistory = async (
  ctx: GitContext,
  { cacheFile, headSha, configHash, readable, writable }: CacheAccess,
): Promise<GitSourceResult> => {
  const cached = readable
    ? await readCache(cacheFile, headSha, configHash)
    : undefined;
  if (cached !== undefined) {
    return cached;
  }
  const { releaseByCommit, latestRelease, hasTags } = await computeReleaseInfo(
    ctx.repoRoot,
  );
  const { entries, truncatedBy } = await computeCommittedEntries(
    ctx,
    releaseByCommit,
  );
  logTruncation(truncatedBy, ctx.maxEntries);
  const history = { entries, latestRelease, hasTags };
  if (writable) {
    await writeCache(cacheFile, headSha, configHash, history);
  }
  return history;
};

/**
 * Builds the "Unreleased" entry. It is never cached: it diffs HEAD against
 * the current working-tree schema on every run. HEAD is loaded with
 * GraphQLFileLoader while the working schema comes from the caller's
 * configured loaders, so custom loaders or transforms can produce spurious
 * changes here (see the @remarks of getGitSource).
 *
 * @param ctx - The git context
 * @param schema - The working-tree schema
 * @returns A promise resolving to the entry, or none without any change
 */
const buildUnreleasedEntries = async (
  ctx: GitContext,
  schema: GraphQLSchema,
): Promise<ChangelogEntry[]> => {
  const headSchema = await loadLastValidSchema(ctx, listRevisions(ctx));
  if (headSchema === undefined) {
    return [];
  }
  const changes = await ctx.compare(headSchema, schema, ctx.compareOptions);
  return changes.length === 0
    ? []
    : [
        {
          ref: "HEAD",
          date: new Date().toISOString(),
          label: UNRELEASED_LABEL,
          changes,
        },
      ];
};

/**
 * Builds the changelog entries from the git history of the schema files.
 *
 * The committed history is cached in `<tmpDir>/git-history-cache/`, keyed by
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
  const shallow = await warnIfShallowClone(repoRoot);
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
    join(dirSafety === "unsafe" ? tmpdir() : cacheDir, WORK_DIR_PREFIX),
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
      schemaPaths: resolvedPaths.map((path) => {
        return JSON.stringify(path);
      }),
      maxEntries,
      diff: config.diff,
      tagsHash,
      diffModuleHash: await hashDiffModule(cwd, config.diff),
    });
    const cacheFile = getCacheFilePath(cacheDir, repoRoot, headSha, configHash);

    const ctx: GitContext = {
      repoRoot,
      matcher,
      sinceSha,
      labels,
      maxEntries,
      workDir,
      compare,
      compareOptions,
    };

    const history = await loadHistory(ctx, {
      cacheFile,
      headSha,
      configHash,
      ...cacheAccessOf(dirSafety, shallow),
    });
    const unreleased = await buildUnreleasedEntries(ctx, schema);
    return { ...history, entries: [...unreleased, ...history.entries] };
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
