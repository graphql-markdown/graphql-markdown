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

import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import {
  ensureSafeDir,
  writeReferenceAtomically,
} from "@graphql-markdown/diff";
import { log, LogLevel } from "@graphql-markdown/logger";
import type { ChangelogConfig, GraphQLSchema } from "@graphql-markdown/types";
import { fileExists } from "@graphql-markdown/utils";

import {
  findRepoRoot,
  isShallowClone,
  listSchemaBlobsAtRef,
  listSchemaCommits,
  listTagRefs,
  readBlobContent,
  resolveCommitRef,
  resolveHead,
} from "./git-adapter.ts";
import { compareCodeUnits } from "./compare.ts";
import { MAX_SCHEMA_FILE_BYTES } from "./schema-files.ts";
import { emptySchema, loadSchemaFromDir } from "./schema-loader.ts";
import {
  dateOnly,
  isChangelogEntry,
  isUpwardRelative,
  type ChangelogEntry,
  type CompareSchemasFn,
  type GitCommit,
  type GitContext,
} from "./types.ts";

/**
 * Maximum number of committed history entries kept in the changelog.
 * Beyond this bound the newest entries win and a log line reports the
 * truncation.
 */
export const MAX_CHANGELOG_ENTRIES: number = 100;

/** Label of the working-tree entry diffed against HEAD. */
export const UNRELEASED_LABEL: string = "Unreleased";

/** Version of the cache file format; bumped to invalidate old caches. */
/** Length of the abbreviated revision shown in log messages. */
const SHORT_REF_LENGTH: number = 7;

const CACHE_VERSION: number = 1;

/** Sub-directory of `tmpDir` holding the changelog cache and scratch data. */
const CACHE_DIR_NAME: string = "changelog";

/** Length of the sha/hash prefixes used in cache file names. */
const CACHE_KEY_PREFIX_LENGTH: number = 12;

/**
 * Maximum number of history cache files kept in the cache directory. Older
 * files are pruned so the cache does not accumulate without bound.
 */
const MAX_CACHE_FILES: number = 10;

/**
 * Age (in milliseconds) after which a leftover `work-*` scratch directory is
 * considered stale (left behind by a crashed run) and pruned: one hour.
 * Younger directories may belong to a concurrent run and are left alone.
 */
const STALE_WORK_DIR_MS: number = 3_600_000;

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
/** A URL reduced to its origin: it may embed credentials or secret query params. */
const redactUrl = (url: string): string => {
  try {
    return new URL(url).origin;
  } catch {
    return "<invalid URL>";
  }
};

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
  return schemaPaths.map((schemaPath) => {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(schemaPath)) {
      throw new Error(
        `The "git" changelog source only supports schema files committed to the repository, got the URL "${redactUrl(schemaPath)}". Use "source: snapshot" for remote schemas.`,
      );
    }
    const absolute = resolve(cwd, schemaPath);
    const rel = relative(repoRoot, absolute);
    // Only a real ".." segment escapes the repository: a name merely
    // starting with two dots (e.g. a directory named "..config") is inside.
    if (isUpwardRelative(rel) || isAbsolute(rel)) {
      throw new Error(
        `The schema path "${schemaPath}" is outside the git repository. The "git" changelog source requires schema files committed to the repository; use "source: snapshot" otherwise.`,
      );
    }
    // Git pathspecs use posix separators on every platform.
    return rel.split(sep).join("/");
  });
};

/**
 * Fails when HEAD holds no GraphQL SDL file under the schema paths: the "git"
 * source can only diff `.graphql`, `.gql` and `.graphqls` files, so other
 * schema formats (introspection JSON, code-first modules) would otherwise
 * produce an empty history and an "Unreleased" entry listing every type.
 */
const assertSchemaFilesAtHead = async (
  repoRoot: string,
  schemaPaths: string[],
): Promise<void> => {
  const blobs = await listSchemaBlobsAtRef(repoRoot, "HEAD", schemaPaths);
  if (blobs.length === 0) {
    const shown = schemaPaths
      .map((path) => {
        return JSON.stringify(path === "" ? "." : path);
      })
      .join(", ");
    throw new Error(
      `The "git" changelog source found no .graphql, .gql or .graphqls file committed under ${shown}. Other schema formats are not supported: use "source: snapshot" instead.`,
    );
  }
};

/**
 * Lists the commits touching the schema paths, newest first, bounded by the
 * `since` ref (exclusive: the schema at `since` is the baseline of the
 * oldest entry) and by `maxEntries` (+1 fetched to detect truncation).
 *
 * @param ctx - The git context
 * @returns A promise resolving to the commits and whether the history was
 *   truncated at `maxEntries`
 */
const listSchemaCommitsCached = async (
  ctx: GitContext,
): Promise<{ commits: GitCommit[]; truncated: boolean }> => {
  return listSchemaCommits(
    ctx.repoRoot,
    ctx.schemaPaths,
    ctx.maxEntries,
    ctx.sinceSha,
  );
};

/** Matches a plain dotted numeric version tag such as `v1.10.0` or `2.3`. */
const NUMERIC_VERSION_TAG: RegExp = /^v?\d+(?:\.\d+)*$/;

/**
 * Splits a numeric version tag into its numeric segments.
 *
 * @param name - A tag name matching {@link NUMERIC_VERSION_TAG}
 * @returns The numeric segments
 */
const versionSegments = (name: string): number[] => {
  return name.replace(/^v/, "").split(".").map(Number);
};

/**
 * Orders tag names so the preferred label comes first: numeric version tags
 * first, highest version first (segments compared numerically, so `v1.10.0`
 * outranks `v1.9.0`), then every other name in code-unit order.
 *
 * @param a - First tag name
 * @param b - Second tag name
 * @returns A negative number when `a` is preferred over `b`, positive when
 *   `b` is, `0` when equal
 */
const compareTagNames = (a: string, b: string): number => {
  const aIsVersion = NUMERIC_VERSION_TAG.test(a);
  const bIsVersion = NUMERIC_VERSION_TAG.test(b);
  if (aIsVersion !== bIsVersion) {
    return aIsVersion ? -1 : 1;
  }
  if (!aIsVersion) {
    return compareCodeUnits(a, b);
  }
  const aSegments = versionSegments(a);
  const bSegments = versionSegments(b);
  const length = Math.max(aSegments.length, bSegments.length);
  for (let index = 0; index < length; index++) {
    const delta = (bSegments[index] ?? 0) - (aSegments[index] ?? 0);
    if (delta !== 0) {
      return delta;
    }
  }
  return compareCodeUnits(a, b);
};

/**
 * Lists every tag of the repository mapped to the commit it points at
 * (annotated tags are peeled). Replaces the previous per-commit
 * `git tag --points-at` walk.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to a map of commit sha to its tag names,
 *   sorted so the first name is the preferred label (see {@link compareTagNames})
 */
const listTagsByCommit = async (
  repoRoot: string,
): Promise<Map<string, string[]>> => {
  const tags = await listTagRefs(repoRoot);
  const tagsByCommit = new Map<string, string[]>();
  for (const tag of tags) {
    const names = tagsByCommit.get(tag.target) ?? [];
    names.push(tag.name);
    tagsByCommit.set(tag.target, names);
  }
  for (const names of tagsByCommit.values()) {
    // The highest version (else code-unit order) is the deterministic "first tag".
    names.sort(compareTagNames);
  }
  return tagsByCommit;
};

/**
 * Hashes the repository tag list for the history cache key. Entry labels
 * come from tags, so adding a tag at an unchanged HEAD, tagging an older
 * commit afterwards, moving, or deleting a tag must invalidate the cached
 * history and relabel the entries — the HEAD sha alone cannot detect any
 * of those.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to the hex hash of the tag list
 */
const hashTagRefs = async (repoRoot: string): Promise<string> => {
  const tags = await listTagRefs(repoRoot);
  const serialized = tags
    .map((tag) => {
      return `refs/tags/${tag.name} ${tag.objectName}`;
    })
    // code-unit order keeps the hash deterministic across machines.
    .sort(compareCodeUnits)
    .join("\n");
  return createHash("sha256").update(serialized).digest("hex");
};

/**
 * Loads the schema at a git revision: the schema files are enumerated by
 * walking the tree at the revision and each blob is read into a per-revision
 * scratch directory, then loaded with `GraphQLFileLoader`.
 *
 * Tree walking + blob reading is used instead of `git archive` because
 * `git archive` respects `.gitattributes` `export-ignore`: a schema file
 * marked export-ignore is silently excluded from the archive at every
 * revision, making it look absent from the whole history (the changelog
 * would list the entire schema as additions at every entry). A pathspec
 * matching no file at the revision simply lists nothing, so a revision with
 * no schema file at all loads as an empty schema, and the diff reports the
 * additions (or removals).
 *
 * @param ctx - The git context
 * @param ref - The revision to load (commit sha, tag, or `HEAD`)
 * @returns A promise resolving to the schema at that revision
 */
const loadSchemaAtRef = async (
  ctx: GitContext,
  ref: string,
): Promise<GraphQLSchema> => {
  const extractDir = join(ctx.workDir, ref.replaceAll(/[^a-zA-Z0-9._-]/g, "_"));
  await mkdir(extractDir, { recursive: true });
  try {
    const blobs = await listSchemaBlobsAtRef(
      ctx.repoRoot,
      ref,
      ctx.schemaPaths,
    );
    for (const { path, oid } of blobs) {
      const content = await readBlobContent(ctx.repoRoot, oid);
      if (content.byteLength > MAX_SCHEMA_FILE_BYTES) {
        log(
          `The schema file "${path}" is larger than ${MAX_SCHEMA_FILE_BYTES} bytes at revision ${ref.slice(0, SHORT_REF_LENGTH)} and is skipped by the changelog.`,
          LogLevel.warn,
        );
        continue;
      }
      const destination = join(extractDir, path);
      // Defense in depth: git tree entries are repository-relative, but a
      // crafted tree object can hold `..` segments; never write outside the
      // scratch directory.
      const relativeToExtract = relative(extractDir, destination);
      if (
        isUpwardRelative(relativeToExtract) ||
        isAbsolute(relativeToExtract)
      ) {
        continue;
      }
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, content);
    }
    return await loadSchemaFromDir(extractDir);
  } finally {
    await rm(extractDir, { recursive: true, force: true });
  }
};

/**
 * Computes the label of an entry: the first tag pointing at the commit in
 * `tags` mode (falling back to the commit date), the commit date in `dates`
 * mode.
 *
 * @param ctx - The git context
 * @param commit - The commit the entry belongs to
 * @param tagsByCommit - The repository tags, mapped by target commit
 * @returns The entry label
 */
const computeLabel = (
  ctx: GitContext,
  commit: GitCommit,
  tagsByCommit: Map<string, string[]>,
): string => {
  const date = dateOnly(commit.date);
  if (ctx.labels === "dates") {
    return date;
  }
  return tagsByCommit.get(commit.sha)?.[0] ?? date;
};

/**
 * Diffs every listed commit against the previous schema revision and builds
 * the committed history entries, newest first.
 *
 * The baseline of the oldest entry is the schema at the `since` ref, the
 * schema at the first commit beyond the entry bound when the history is
 * truncated, or an empty schema when the listed commit is the first schema
 * revision ever.
 *
 * Schemas are loaded and diffed pairwise, oldest revision first: only the
 * previous schema and the current one are held in memory at any time (two
 * schemas at peak instead of one per revision). Entries are collected oldest
 * first and reversed once at the end.
 *
 * @param ctx - The git context
 * @param commits - The commits to build entries from (newest first, at most
 *   `maxEntries + 1`)
 * @returns A promise resolving to the entries, newest first
 */
const computeCommittedEntries = async (
  ctx: GitContext,
  commits: GitCommit[],
): Promise<ChangelogEntry[]> => {
  const entryCommits = commits.slice(0, ctx.maxEntries);
  if (entryCommits.length === 0) {
    return [];
  }
  // The extra fetched commit (or the `since` ref) is the diff baseline of
  // the oldest entry; without either, the baseline is an empty schema.
  const baselineRef: string | undefined =
    commits.length > ctx.maxEntries
      ? commits.at(ctx.maxEntries)?.sha
      : ctx.sinceSha;

  // One batched tag listing for all entries (none needed in "dates" mode).
  const tagsByCommit =
    ctx.labels === "tags"
      ? await listTagsByCommit(ctx.repoRoot)
      : new Map<string, string[]>();

  // Walk the revisions oldest first, diffing each against the previous one.
  // The previous schema is discarded as soon as the next one is loaded, so
  // at most two schemas are held in memory regardless of the history length.
  const entries: ChangelogEntry[] = [];
  let previousSchema: GraphQLSchema =
    baselineRef !== undefined
      ? await loadSchemaAtRef(ctx, baselineRef)
      : emptySchema();
  for (let index = entryCommits.length - 1; index >= 0; index--) {
    const commit = entryCommits[index] as GitCommit;
    const currentSchema = await loadSchemaAtRef(ctx, commit.sha);
    const changes = await ctx.compare(
      previousSchema,
      currentSchema,
      ctx.compareOptions,
    );
    entries.push({
      ref: commit.sha,
      date: commit.date,
      label: computeLabel(ctx, commit, tagsByCommit),
      changes,
    });
    previousSchema = currentSchema;
  }
  // Entries were collected oldest first; the output is newest first.
  entries.reverse();
  return entries;
};

/** The on-disk cache file shape. */
interface ChangelogCacheFile {
  version: number;
  headSha: string;
  configHash: string;
  entries: ChangelogEntry[];
}

/** Value used in the cache key when a version or file cannot be read. */
const UNKNOWN_HASH_INPUT: string = "unknown";

/**
 * Reads the version of an installed package, for the cache key.
 *
 * @param specifier - The `package.json` specifier, resolved from this module
 * @returns The version, or `"unknown"` when it cannot be resolved
 */
const readPackageVersion = (specifier: string): string => {
  try {
    const pkg = createRequire(__filename)(specifier) as {
      version?: unknown;
    };
    return typeof pkg.version === "string" ? pkg.version : UNKNOWN_HASH_INPUT;
  } catch {
    return UNKNOWN_HASH_INPUT;
  }
};

/**
 * Tells whether a diff module specifier is a relative or absolute file path
 * (package names and URLs are not).
 *
 * @param specifier - The configured module specifier
 * @returns `true` for a relative (`.`-prefixed) or absolute path
 */
const isFileModuleSpecifier = (specifier: string): boolean => {
  return specifier.startsWith(".") || isAbsolute(specifier);
};

/**
 * Hashes the content of a file-path diff module (best effort), so editing
 * the module invalidates the cached history. Package-name modules and
 * unreadable files yield `undefined`.
 *
 * @param cwd - The directory relative module paths resolve from
 * @param diff - The changelog diff configuration
 * @returns A promise resolving to the content hash, or `undefined`
 */
const hashDiffModule = async (
  cwd: string,
  diff: ChangelogConfig["diff"],
): Promise<string | undefined> => {
  if (diff === undefined || !isFileModuleSpecifier(diff.module)) {
    return undefined;
  }
  try {
    const content = await readFile(resolve(cwd, diff.module));
    return createHash("sha256").update(content).digest("hex");
  } catch {
    return undefined;
  }
};

/**
 * Hashes the inputs that determine the committed history entries, so a
 * change to any of them invalidates the cache. The HEAD sha is part of the
 * cache file name; the resolved `since` sha is hashed so a moved tag
 * invalidates too. The repository root is part of the hash so two
 * repositories sharing the same `tmpDir` never collide on a cache file
 * (cross-repo cache poisoning). The tag list hash makes adding, removing, or
 * moving a tag invalidate the cache, since labels come from tags. The
 * changelog and diff package versions and the content of a relative-path diff
 * module are hashed too, so upgrading or editing them recomputes the history.
 *
 * @param input - The cache key inputs
 * @returns The hex config hash
 */
const hashConfig = (input: {
  repoRoot: string;
  sinceSha: string | undefined;
  labels: string;
  schemaPaths: string[];
  maxEntries: number;
  diff: ChangelogConfig["diff"];
  tagsHash: string;
  diffModuleHash: string | undefined;
}): string => {
  return createHash("sha256")
    .update(
      JSON.stringify({
        version: CACHE_VERSION,
        changelogVersion: readPackageVersion("../package.json"),
        diffVersion: readPackageVersion("@graphql-markdown/diff/package.json"),
        ...input,
      }),
    )
    .digest("hex");
};

/**
 * Tells whether a parsed cache file matches the current cache version, HEAD
 * and configuration.
 *
 * @param parsed - The parsed cache file
 * @param headSha - The current HEAD sha
 * @param configHash - The current config hash
 * @returns `true` when the cache can be reused
 */
const isCacheCurrent = (
  parsed: Partial<ChangelogCacheFile>,
  headSha: string,
  configHash: string,
): boolean => {
  return (
    parsed.version === CACHE_VERSION &&
    parsed.headSha === headSha &&
    parsed.configHash === configHash
  );
};

/**
 * Reads the committed history cache. Any missing, unreadable, or mismatched
 * cache is a cache miss: the cache is disposable derived data, never a
 * source of truth. Entries that fail shape validation are skipped with a
 * warning rather than crashing the render.
 *
 * @param cacheFile - The cache file path
 * @param headSha - The current HEAD sha
 * @param configHash - The current config hash
 * @returns A promise resolving to the cached entries, or `undefined` on a
 *   miss
 */
const readCache = async (
  cacheFile: string,
  headSha: string,
  configHash: string,
): Promise<ChangelogEntry[] | undefined> => {
  if (!(await fileExists(cacheFile))) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(
      await readFile(cacheFile, "utf8"),
    ) as Partial<ChangelogCacheFile>;
    if (
      !isCacheCurrent(parsed, headSha, configHash) ||
      !Array.isArray(parsed.entries)
    ) {
      return undefined;
    }
    const entries = parsed.entries.filter(isChangelogEntry);
    if (entries.length !== parsed.entries.length) {
      const skipped = parsed.entries.length - entries.length;
      log(
        `The changelog cache contained ${skipped} malformed ${skipped === 1 ? "entry" : "entries"} (skipped); ${entries.length} valid ${entries.length === 1 ? "entry was" : "entries were"} kept.`,
        LogLevel.warn,
      );
    }
    return entries;
  } catch {
    return undefined;
  }
};

/**
 * Writes the committed history cache atomically (same guarantee as the
 * schema reference writes of `@graphql-markdown/diff`).
 *
 * @param cacheFile - The cache file path
 * @param cache - The cache content
 * @returns A promise resolving once the cache is written
 */
const writeCache = async (
  cacheFile: string,
  cache: ChangelogCacheFile,
): Promise<void> => {
  await writeReferenceAtomically(cacheFile, JSON.stringify(cache, null, 2));
};

/**
 * Removes a file or directory if it exists, ignoring any error. Used by the
 * best-effort cache pruning, which must never fail the run.
 *
 * @param path - The path to remove
 */
const removeQuietly = async (path: string): Promise<void> => {
  try {
    await rm(path, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup: nothing to do when the removal fails.
  }
};

/**
 * Prunes the cache directory so it does not accumulate without bound:
 * keeps only the {@link MAX_CACHE_FILES} most recent history cache files
 * (by modification time) and deletes older ones, and removes stale `work-*`
 * scratch directories left behind by crashed runs (younger ones may belong
 * to a concurrent run and are left alone). Best-effort: never throws.
 *
 * @param cacheDir - The changelog cache directory
 * @returns A promise resolving once pruning ran
 */
const pruneCache = async (cacheDir: string): Promise<void> => {
  try {
    const names = await readdir(cacheDir);
    const now = Date.now();
    await Promise.all(
      names
        .filter((name) => {
          return name.startsWith("work-");
        })
        .map(async (name) => {
          const path = join(cacheDir, name);
          try {
            const stats = await stat(path);
            if (now - stats.mtimeMs > STALE_WORK_DIR_MS) {
              await removeQuietly(path);
            }
          } catch {
            // Already gone: nothing to prune.
          }
        }),
    );
    const historyFiles = names.filter((name) => {
      return name.startsWith("history-") && name.endsWith(".json");
    });
    if (historyFiles.length <= MAX_CACHE_FILES) {
      return;
    }
    const withMtime = await Promise.all(
      historyFiles.map(async (name) => {
        try {
          return { name, mtimeMs: (await stat(join(cacheDir, name))).mtimeMs };
        } catch {
          return { name, mtimeMs: 0 };
        }
      }),
    );
    // Newest first; files beyond the bound are deleted.
    withMtime.sort((a, b) => {
      return b.mtimeMs - a.mtimeMs;
    });
    await Promise.all(
      withMtime.slice(MAX_CACHE_FILES).map(async ({ name }) => {
        await removeQuietly(join(cacheDir, name));
      }),
    );
  } catch {
    // Pruning is best-effort cleanup; never fail the run over it.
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
  /** Whether `tmpDir` is the default cache folder chosen by core; when true, the cache directory is validated with the diff package's `ensureSafeDir` before being read or written. */
  isDefaultTmpDir?: boolean;
}

/**
 * Builds the changelog entries from the git history of the schema files.
 *
 * The committed history is cached in `<tmpDir>/changelog/`, keyed by
 * repository root + HEAD sha + config hash (including a hash of the tag
 * list, so adding, removing, or moving a tag invalidates it): an unchanged
 * repository costs one schema load of HEAD (for the Unreleased entry)
 * instead of a full history walk. The cache directory is validated with the diff package's
 * `ensureSafeDir` when `tmpDir` is the default cache folder, and pruned to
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
 * @returns A promise resolving to the entries, newest first
 */
export const getGitSourceEntries = async (
  options: GitSourceOptions,
): Promise<ChangelogEntry[]> => {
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
  await assertSchemaFilesAtHead(repoRoot, resolvedPaths);

  const cacheDir = join(tmpDir, CACHE_DIR_NAME);
  await mkdir(cacheDir, { recursive: true });
  // Cache poisoning protection: validate the cache directory before reading
  // or writing it. "safe" allows reads and writes, "tightened" distrusts the
  // existing content (cache miss) but allows writes, "unsafe" allows neither.
  const dirSafety = await ensureSafeDir(cacheDir, isDefaultTmpDir);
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
    // The repository identity is part of the cache file name, so two
    // repositories sharing the same tmpDir never collide on a cache file.
    const repoHash = createHash("sha256")
      .update(repoRoot)
      .digest("hex")
      .slice(0, CACHE_KEY_PREFIX_LENGTH);
    const cacheFile = join(
      cacheDir,
      `history-${repoHash}-${headSha.slice(0, CACHE_KEY_PREFIX_LENGTH)}-${configHash.slice(0, CACHE_KEY_PREFIX_LENGTH)}.json`,
    );

    const ctx: GitContext = {
      repoRoot,
      schemaPaths: resolvedPaths,
      sinceSha,
      labels,
      maxEntries,
      workDir,
      compare,
      compareOptions,
    };

    let entries =
      dirSafety === "safe"
        ? await readCache(cacheFile, headSha, configHash)
        : undefined;
    if (entries === undefined) {
      const { commits, truncated } = await listSchemaCommitsCached(ctx);
      if (truncated) {
        log(
          `The changelog history is truncated to the newest ${maxEntries} entries.`,
          LogLevel.info,
        );
      }
      entries = await computeCommittedEntries(ctx, commits);
      if (dirSafety !== "unsafe") {
        await writeCache(cacheFile, {
          version: CACHE_VERSION,
          headSha,
          configHash,
          entries,
        });
      }
    }

    // The Unreleased entry is never cached: it diffs HEAD against the
    // current working-tree schema on every run. HEAD is loaded with
    // GraphQLFileLoader while the working schema comes from the caller's
    // configured loaders, so custom loaders or transforms can produce
    // spurious changes here (see the @remarks of getGitSourceEntries).
    const headSchema = await loadSchemaAtRef(ctx, "HEAD");
    const unreleasedChanges = await compare(headSchema, schema, compareOptions);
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
    return entries;
  } finally {
    await rm(workDir, { recursive: true, force: true });
    // Bound the cache growth and clean up scratch dirs of crashed runs.
    if (dirSafety !== "unsafe") {
      await pruneCache(cacheDir);
    }
  }
};
