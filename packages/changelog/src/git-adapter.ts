/**
 * Pure-JS git adapter over isomorphic-git: replaces the `git` executable
 * calls so the changelog works in environments without git installed
 * (minimal containers, serverless). Each function maps one git subcommand
 * used by the git source.
 *
 * @module
 */

import * as fs from "node:fs";
import { access } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

import git from "isomorphic-git";

import {
  GRAPHQL_FILE_PATTERN,
  MAX_SCHEMA_FILES,
  MAX_TREE_DEPTH,
} from "./schema-files.ts";
import type { GitCommit } from "./types.ts";

/** An entry of isomorphic-git's `log` result. */
type LogEntry = Awaited<ReturnType<typeof git.log>>[number];

/** Prefix of the pointer line in a `.git` file (worktree/submodule). */
const GITDIR_PREFIX = "gitdir:";

/** A tagged ref: the tag name and the commit it points at (peeled). */
export interface TagRef {
  /** Tag short name (e.g. "v1.0.0"). */
  name: string;
  /** Commit sha the tag resolves to (annotated tags peeled). */
  target: string;
  /** The tag object's own sha (differs from `target` for annotated tags). */
  objectName: string;
}

/**
 * Resolves the repository root from a directory inside it, equivalent to
 * `git rev-parse --show-toplevel`.
 *
 * @param cwd - The directory to resolve from
 * @returns A promise resolving to the absolute repository root path
 * @throws Error when `cwd` is not inside a git repository
 */
export const findRepoRoot = async (cwd: string): Promise<string> => {
  try {
    return await git.findRoot({ fs, filepath: cwd });
  } catch (error: unknown) {
    throw new Error(
      'The "git" changelog source requires a git repository, but the working directory is not inside one. Use "source: snapshot" for schemas without git history.',
      { cause: error },
    );
  }
};

/**
 * Resolves the real git directory, handling worktrees and submodules where
 * `.git` is a file containing a `gitdir: <path>` pointer instead of a
 * directory.
 *
 * @param repoRoot - The repository root (working tree root)
 * @returns A promise resolving to the absolute git directory path
 */
const resolveGitDir = async (repoRoot: string): Promise<string> => {
  const dotGit = join(repoRoot, ".git");
  try {
    const stats = await fs.promises.stat(dotGit);
    if (stats.isDirectory()) {
      return dotGit;
    }
    // .git is a file (worktree/submodule): parse the gitdir pointer.
    const content = await fs.promises.readFile(dotGit, "utf8");
    // Plain string ops instead of a regex: avoids backtracking (S8786).
    const pointer = content.split(/\r?\n/).find((line) => {
      return line.startsWith(GITDIR_PREFIX);
    });
    if (pointer !== undefined) {
      const gitdir = pointer.slice(GITDIR_PREFIX.length).trim();
      return isAbsolute(gitdir) ? gitdir : resolve(repoRoot, gitdir);
    }
  } catch {
    // Fall through to the default.
  }
  return dotGit;
};

/**
 * Tells whether the repository is a shallow clone. Checks for the `shallow`
 * file in the real git directory (resolved through the `.git` pointer file
 * in worktrees and submodules).
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to `true` when the repo is a shallow clone
 */
export const isShallowClone = async (repoRoot: string): Promise<boolean> => {
  try {
    const gitDir = await resolveGitDir(repoRoot);
    await access(join(gitDir, "shallow"));
    return true;
  } catch {
    return false;
  }
};

/** Highest ASCII control character code (unit separator). */
const MAX_CONTROL_CODE: number = 0x1f;

/** The ASCII DEL control character code. */
const DEL_CODE: number = 0x7f;

/**
 * Tells whether a string holds a backslash or an ASCII control character.
 *
 * @param value - The string to check
 * @returns `true` when an unsafe character is present
 */
const hasUnsafeRefChar = (value: string): boolean => {
  return [...value].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return char === "\\" || code <= MAX_CONTROL_CODE || code === DEL_CODE;
  });
};

/**
 * Tells whether a user-declared ref is free of path tricks before it reaches
 * isomorphic-git, which maps refs to file paths: no `..` segment, no leading
 * `/`, no backslash and no control character.
 *
 * @param ref - The ref to check
 * @returns `true` when the ref is safe to resolve
 */
const isSafeRef = (ref: string): boolean => {
  return (
    ref !== "" &&
    !ref.startsWith("/") &&
    !hasUnsafeRefChar(ref) &&
    !ref.split("/").includes("..")
  );
};

/**
 * Resolves a ref (tag, branch, or commit sha, full or abbreviated) to a
 * commit sha. Annotated tags are peeled to their target commit.
 *
 * @param repoRoot - The repository root
 * @param ref - The ref to resolve
 * @returns A promise resolving to the commit sha
 * @throws Error when the ref cannot be resolved to a commit
 */
export const resolveCommitRef = async (
  repoRoot: string,
  ref: string,
): Promise<string> => {
  if (!isSafeRef(ref)) {
    throw new Error(
      `Invalid ref "${ref}": expected a tag or a commit sha (dates are not supported).`,
    );
  }
  try {
    // Try as a ref first (branch, tag); fall back to expandOid for abbreviated shas.
    let oid: string;
    try {
      oid = await git.resolveRef({ fs, dir: repoRoot, ref, depth: 10 });
    } catch {
      oid = await git.expandOid({ fs, dir: repoRoot, oid: ref });
    }
    // readCommit peels annotated tag objects to their target commit.
    const commit = await git.readCommit({ fs, dir: repoRoot, oid });
    return commit.oid;
  } catch {
    throw new Error(
      `Invalid ref "${ref}": expected a tag or a commit sha (dates are not supported).`,
    );
  }
};

/**
 * Resolves HEAD to a commit sha, equivalent to `git rev-parse HEAD`.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to the HEAD commit sha
 * @throws Error when HEAD is unborn (empty repository)
 */
export const resolveHead = async (repoRoot: string): Promise<string> => {
  try {
    return await git.resolveRef({ fs, dir: repoRoot, ref: "HEAD" });
  } catch (error: unknown) {
    throw new Error(
      'The "git" changelog source could not resolve HEAD: the repository has no commits yet. Commit the schema files first, or use "source: snapshot" for schemas without git history.',
      { cause: error },
    );
  }
};

/** Milliseconds in one second. */
const MS_PER_SECOND: number = 1000;
/** Seconds in one minute. */
const SECONDS_PER_MINUTE: number = 60;
/** Minutes in one hour. */
const MINUTES_PER_HOUR: number = 60;

/**
 * Converts a git committer/author timestamp + timezone offset to a strict
 * ISO 8601 string (matching `git log --format=%cI`).
 *
 * @param timestamp - Unix seconds
 * @param timezoneOffset - isomorphic-git's offset in minutes, following the
 *   JS `Date.getTimezoneOffset()` convention (positive = behind UTC, e.g.
 *   300 for UTC-5). Negated to the git convention (minutes ahead of UTC).
 * @returns The ISO 8601 date-time string in the commit's original timezone
 */
const toIsoDate = (timestamp: number, timezoneOffset: number): string => {
  // Negate: JS convention (positive = behind UTC) → git convention (positive = ahead).
  const gitOffsetMinutes = -timezoneOffset;
  const localMs =
    timestamp * MS_PER_SECOND +
    gitOffsetMinutes * SECONDS_PER_MINUTE * MS_PER_SECOND;
  // Format the shifted instant as if it were UTC, then swap the "Z" for the
  // original offset. This avoids the many getUTC* branches of manual formatting.
  const iso = new Date(localMs).toISOString();
  const [datePart = "", timePart = ""] = iso.split("T");
  const time = timePart.replace(/\.\d+Z$/, "");
  const sign = gitOffsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(gitOffsetMinutes);
  const oh = String(Math.floor(absOffset / MINUTES_PER_HOUR)).padStart(2, "0");
  const om = String(absOffset % MINUTES_PER_HOUR).padStart(2, "0");
  return `${datePart}T${time}${sign}${oh}:${om}`;
};

/**
 * Checks whether a changed file path intersects any of the schema paths
 * (exact match or under a directory pathspec).
 *
 * @param changedPath - The file path changed in a commit
 * @param schemaPaths - Repository-relative schema paths
 * @returns `true` when the changed path matches a schema path
 */
const pathIntersects = (
  changedPath: string,
  schemaPaths: string[],
): boolean => {
  return schemaPaths.some((p) => {
    return p === "" || changedPath === p || changedPath.startsWith(`${p}/`);
  });
};

/**
 * Walks one schema path with isomorphic-git's per-filepath `log`, returning
 * an empty array when the path is absent at HEAD (moved/deleted schema) or
 * the walk fails — a single bad path must not reject the whole changelog.
 *
 * @param repoRoot - The repository root
 * @param path - The schema path to walk
 * @param depth - The maximum number of commits to return
 * @returns A promise resolving to the commits touching that path
 */
const logPath = async (
  repoRoot: string,
  path: string,
  depth: number,
): Promise<ReturnType<typeof git.log>> => {
  try {
    return await git.log({
      fs,
      dir: repoRoot,
      filepath: path,
      ref: "HEAD",
      depth,
      force: true,
    });
  } catch {
    return [];
  }
};

/** Walk bound for the ancestry-order log and the `since` walk. */
const WALK_BOUND: number = 10_000;

/**
 * Converts an isomorphic-git log entry to a {@link GitCommit}. The committer
 * timestamp is kept for display only.
 *
 * @param entry - The log entry
 * @returns The commit
 */
const toGitCommit = (entry: LogEntry): GitCommit => {
  return {
    sha: entry.oid,
    date: toIsoDate(
      entry.commit.committer.timestamp,
      entry.commit.committer.timezoneOffset,
    ),
  };
};

/**
 * Maps each commit reachable from HEAD to its position in git's own log
 * order (newest first, ancestors after descendants), so merged per-path
 * lists can be ordered by ancestry instead of by forgeable timestamps.
 *
 * @param repoRoot - The repository root
 * @param walkBound - The maximum number of commits walked from HEAD
 * @returns A promise resolving to the sha to position map
 */
const ancestryPositions = async (
  repoRoot: string,
  walkBound: number,
): Promise<Map<string, number>> => {
  const walked = await git.log({
    fs,
    dir: repoRoot,
    ref: "HEAD",
    depth: walkBound,
    force: true,
  });
  return new Map(
    walked.map((entry, index) => {
      return [entry.oid, index] as const;
    }),
  );
};

/**
 * Walks the per-path logs without a `sinceSha` bound: each schema path is
 * walked with `logPath`, the results are merged and deduplicated by oid, and
 * ordered by ancestry (the order `git.log` returns from HEAD), never by
 * committer timestamp: rebased, skewed or forged timestamps would otherwise
 * make consecutive entries diff against a non-ancestor. A single path keeps
 * its own log order; several paths are merged by their position in one
 * `git.log` of HEAD.
 *
 * @param repoRoot - The repository root
 * @param schemaPaths - Repository-relative schema paths
 * @param depth - The maximum number of commits to return (maxEntries + 1)
 * @param maxEntries - The entry cap, for the truncation flag
 * @param walkBound - The ancestry walk bound; commits beyond it have no
 *   ancestry position, so they are dropped and the result is truncated
 * @returns The merged commits and whether the history was truncated
 */
const listCommitsPerPath = async (
  repoRoot: string,
  schemaPaths: string[],
  depth: number,
  maxEntries: number,
  walkBound: number,
): Promise<{ commits: GitCommit[]; truncated: boolean }> => {
  const perPath = await Promise.all(
    schemaPaths.map(async (path) => {
      return logPath(repoRoot, path, depth);
    }),
  );
  const byOid = new Map<string, GitCommit>();
  for (const entries of perPath) {
    for (const entry of entries) {
      if (!byOid.has(entry.oid)) {
        byOid.set(entry.oid, toGitCommit(entry));
      }
    }
  }
  let all = [...byOid.values()];
  let beyondWalk = false;
  if (perPath.length > 1) {
    const positions = await ancestryPositions(repoRoot, walkBound);
    const total = all.length;
    all = all.filter((commit) => {
      return positions.has(commit.sha);
    });
    beyondWalk = all.length < total;
    all.sort((a, b) => {
      return (positions.get(a.sha) ?? 0) - (positions.get(b.sha) ?? 0);
    });
  }
  return {
    commits: all.slice(0, depth),
    truncated: beyondWalk || all.length > maxEntries,
  };
};

/** Length of the abbreviated commit sha shown in messages. */
const SHORT_SHA_LENGTH = 7;

/**
 * Tells whether a log entry is a commit of its own schema change: a
 * non-merge commit whose changed files (against its first parent) intersect
 * the schema paths. A merge brings no new schema change of its own.
 *
 * @param entry - The log entry (walked with `includeChanges`)
 * @param schemaPaths - Repository-relative schema paths
 * @returns `true` when the commit counts as touching the schema
 */
const isTouched = (entry: LogEntry, schemaPaths: string[]): boolean => {
  if (entry.commit.parent.length > 1) {
    return false;
  }
  return (entry.commit.changes ?? []).some((change) => {
    const changedPath = change[2];
    return (
      typeof changedPath === "string" &&
      pathIntersects(changedPath, schemaPaths)
    );
  });
};

/**
 * Fails when the whole history was walked without meeting `sinceSha` (and
 * without hitting the entry cap first): it is not an ancestor of HEAD, so the
 * range is meaningless and silently reporting unrelated commits would be wrong.
 *
 * @param sinceSha - The `since` commit sha
 * @param state - Whether `since` was found, the walk stopped early, and the walk length
 * @throws Error when `sinceSha` is not an ancestor of HEAD
 */
const assertSinceReached = (
  sinceSha: string,
  state: { foundSince: boolean; cappedEarly: boolean; walkedLength: number },
): void => {
  if (
    !state.foundSince &&
    !state.cappedEarly &&
    state.walkedLength < WALK_BOUND
  ) {
    throw new Error(
      `The "changelog.since" commit ${sinceSha.slice(0, SHORT_SHA_LENGTH)} is not an ancestor of HEAD.`,
    );
  }
};

/**
 * Walks the history from HEAD with `includeChanges`, stopping at `sinceSha`
 * (exclusive range, matching `A..HEAD`), keeping only non-merge commits whose
 * changed files intersect the schema paths. Reports truncation both at the
 * entry cap and when the walk bound is reached without finding `sinceSha`.
 *
 * @param repoRoot - The repository root
 * @param schemaPaths - Repository-relative schema paths
 * @param maxEntries - The entry cap
 * @param sinceSha - The exclusive lower bound commit sha
 * @returns The matching commits (newest first) and the truncation flag
 */
const listCommitsSince = async (
  repoRoot: string,
  schemaPaths: string[],
  maxEntries: number,
  sinceSha: string,
): Promise<{ commits: GitCommit[]; truncated: boolean }> => {
  const walked = await git.log({
    fs,
    dir: repoRoot,
    ref: "HEAD",
    depth: WALK_BOUND,
    includeChanges: true,
  });
  const matching: GitCommit[] = [];
  let foundSince = false;
  let cappedEarly = false;
  for (const entry of walked) {
    if (entry.oid === sinceSha) {
      foundSince = true;
      break; // exclusive range: sinceSha..HEAD
    }
    if (isTouched(entry, schemaPaths)) {
      matching.push(toGitCommit(entry));
      if (matching.length > maxEntries) {
        cappedEarly = true;
        break;
      }
    }
  }
  assertSinceReached(sinceSha, {
    foundSince,
    cappedEarly,
    walkedLength: walked.length,
  });
  // If the walk hit the bound without reaching sinceSha, the range may be
  // incomplete: report it as truncated so the caller logs it.
  return {
    commits: matching.slice(0, maxEntries + 1),
    truncated: cappedEarly || (!foundSince && walked.length >= WALK_BOUND),
  };
};

/**
 * Lists the commits touching any of the schema paths, newest first,
 * equivalent to `git log --format=%H%x09%cI -n <maxEntries+1> [sinceSha..HEAD] -- <paths>`.
 *
 * @param repoRoot - The repository root
 * @param schemaPaths - Repository-relative schema paths (posix separators)
 * @param maxEntries - The maximum number of entries wanted
 * @param sinceSha - The exclusive lower bound commit sha, when set
 * @param walkBound - The ancestry walk bound (defaults to {@link WALK_BOUND})
 * @returns A promise resolving to the commits (newest first) and whether
 *   the history was truncated at `maxEntries`
 */
export const listSchemaCommits = async (
  repoRoot: string,
  schemaPaths: string[],
  maxEntries: number,
  sinceSha: string | undefined,
  walkBound: number = WALK_BOUND,
): Promise<{ commits: GitCommit[]; truncated: boolean }> => {
  const depth = maxEntries + 1;
  if (sinceSha === undefined) {
    return listCommitsPerPath(
      repoRoot,
      schemaPaths,
      depth,
      maxEntries,
      walkBound,
    );
  }
  return listCommitsSince(repoRoot, schemaPaths, maxEntries, sinceSha);
};

/**
 * Lists every tag of the repository, equivalent to
 * `git for-each-ref --format=%(objectname)%09%(*objectname)%09%(refname:short) refs/tags`.
 * Annotated tags are peeled to their target commit.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to the tag refs
 */
export const listTagRefs = async (repoRoot: string): Promise<TagRef[]> => {
  const tagNames = await git.listTags({ fs, dir: repoRoot });
  const tags: TagRef[] = [];
  for (const name of tagNames) {
    try {
      const objectName = await git.resolveRef({
        fs,
        dir: repoRoot,
        ref: `refs/tags/${name}`,
      });
      // Peel annotated tags to their target commit.
      let target = objectName;
      try {
        const tag = await git.readTag({ fs, dir: repoRoot, oid: objectName });
        target = tag.tag.object;
      } catch {
        // Lightweight tag: the ref points directly at a commit.
      }
      tags.push({ name, target, objectName });
    } catch {
      // Unresolvable tag: skip.
    }
  }
  return tags;
};

/**
 * Tells whether a tree entry can contain a schema path, to prune the walk.
 *
 * @param entryPath - The repository-relative tree path
 * @param schemaPaths - Repository-relative schema paths to match
 * @returns True when the subtree may hold schema files
 */
const isSchemaPathCandidate = (
  entryPath: string,
  schemaPaths: string[],
): boolean => {
  return schemaPaths.some((p) => {
    return (
      p === "" ||
      p === entryPath ||
      p.startsWith(`${entryPath}/`) ||
      entryPath.startsWith(`${p}/`)
    );
  });
};

/**
 * Tells whether a blob path is a GraphQL file under one of the schema paths.
 *
 * @param entryPath - The repository-relative blob path
 * @param schemaPaths - Repository-relative schema paths to match
 * @returns True when the blob is a schema file
 */
const isSchemaBlobPath = (
  entryPath: string,
  schemaPaths: string[],
): boolean => {
  if (!GRAPHQL_FILE_PATTERN.test(entryPath)) {
    return false;
  }
  return schemaPaths.some((p) => {
    return p === "" || entryPath === p || entryPath.startsWith(`${p}/`);
  });
};

/**
 * Appends a schema blob to the result, enforcing the file cap.
 *
 * @param result - The collected `{ path, oid }` pairs
 * @param entryPath - The blob path
 * @param oid - The blob sha
 * @throws When the cap on schema files is exceeded
 */
const collectSchemaBlob = (
  result: { path: string; oid: string }[],
  entryPath: string,
  oid: string,
): void => {
  if (result.length >= MAX_SCHEMA_FILES) {
    throw new Error(
      `The schema paths match more than ${MAX_SCHEMA_FILES} GraphQL files at one revision: narrow "schema" to the schema directory.`,
    );
  }
  result.push({ path: entryPath, oid });
};

/**
 * Lists the blob entries of the schema paths at a revision by walking the
 * tree, equivalent to `git ls-tree -r -z <ref> -- <paths>`. Returns
 * `{ path, oid }` pairs for blobs only (submodule commits are skipped).
 *
 * @param repoRoot - The repository root
 * @param ref - The revision (commit sha or "HEAD")
 * @param schemaPaths - Repository-relative schema paths to match
 * @returns A promise resolving to blob `{ path, oid }` pairs
 */
export const listSchemaBlobsAtRef = async (
  repoRoot: string,
  ref: string,
  schemaPaths: string[],
): Promise<{ path: string; oid: string }[]> => {
  // Resolve the ref to a commit, then read its tree.
  const commitOid = await git.resolveRef({
    fs,
    dir: repoRoot,
    ref,
    depth: 10,
  });
  const commit = await git.readCommit({ fs, dir: repoRoot, oid: commitOid });
  const result: { path: string; oid: string }[] = [];

  const walkTree = async (
    treeOid: string,
    prefix: string,
    depth: number,
  ): Promise<void> => {
    if (depth > MAX_TREE_DEPTH) {
      return;
    }
    const { tree } = await git.readTree({ fs, dir: repoRoot, oid: treeOid });
    for (const entry of tree) {
      const entryPath = prefix === "" ? entry.path : `${prefix}/${entry.path}`;
      if (entry.type === "tree") {
        if (isSchemaPathCandidate(entryPath, schemaPaths)) {
          await walkTree(entry.oid, entryPath, depth + 1);
        }
      } else if (
        entry.type === "blob" &&
        isSchemaBlobPath(entryPath, schemaPaths)
      ) {
        collectSchemaBlob(result, entryPath, entry.oid);
      }
      // "commit" entries (submodules) are skipped.
    }
  };

  await walkTree(commit.commit.tree, "", 0);
  return result;
};

/**
 * Reads a blob's content, equivalent to `git cat-file blob <sha>`.
 *
 * @param repoRoot - The repository root
 * @param oid - The blob sha
 * @returns A promise resolving to the blob content as a Uint8Array
 */
export const readBlobContent = async (
  repoRoot: string,
  oid: string,
): Promise<Uint8Array> => {
  const { blob } = await git.readBlob({ fs, dir: repoRoot, oid });
  return blob;
};
