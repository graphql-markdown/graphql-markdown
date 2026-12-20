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
import { join } from "node:path";

import git from "isomorphic-git";

import type { GitCommit } from "./types.ts";
import { compareCodeUnits } from "./types.ts";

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
 * Tells whether the repository is a shallow clone, equivalent to
 * `git rev-parse --is-shallow-repository`. Checks for the `.git/shallow`
 * file that git writes on shallow clones.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to `true` when the repo is a shallow clone
 */
export const isShallowClone = async (repoRoot: string): Promise<boolean> => {
  try {
    await access(join(repoRoot, ".git", "shallow"));
    return true;
  } catch {
    return false;
  }
};

/**
 * Resolves a ref (tag, branch, or commit sha) to a commit sha, equivalent
 * to `git rev-parse --verify --end-of-options <ref>^{commit}`. Annotated
 * tags are peeled to their target commit.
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
  try {
    // resolveRef handles branches, tags, and full/abbreviated shas.
    const oid = await git.resolveRef({
      fs,
      dir: repoRoot,
      ref,
      depth: 10,
    });
    // Verify it is a commit (peels annotated tags).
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
 * @param timezoneOffset - Offset in minutes (git convention: positive = ahead of UTC)
 * @returns The ISO 8601 date-time string
 */
const toIsoDate = (timestamp: number, timezoneOffset: number): string => {
  // timezoneOffset in git is minutes ahead of UTC (e.g. -300 for UTC-5).
  // Convert to a Date in UTC, then shift by the offset to express local time.
  const utcMs = timestamp * MS_PER_SECOND;
  const offsetMs = timezoneOffset * SECONDS_PER_MINUTE * MS_PER_SECOND;
  const localMs = utcMs + offsetMs;
  const date = new Date(localMs);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const min = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  const sign = timezoneOffset >= 0 ? "+" : "-";
  const absOffset = Math.abs(timezoneOffset);
  const oh = String(Math.floor(absOffset / MINUTES_PER_HOUR)).padStart(2, "0");
  const om = String(absOffset % MINUTES_PER_HOUR).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}${sign}${oh}:${om}`;
};

/**
 * Lists the commits touching any of the schema paths, newest first,
 * equivalent to `git log --format=%H%x09%cI -n <maxEntries+1> [sinceSha..HEAD] -- <paths>`.
 *
 * Without a `sinceSha`, each schema path is walked with isomorphic-git's
 * per-filepath `log` (which filters internally and stops at `depth`),
 * then the per-path results are merged, deduplicated by oid, sorted by
 * committer date descending, and capped — this yields the same set as
 * `git log -n N -- p1 -- p2 …` because the top N of the union is always
 * contained in the union of each path's top N.
 *
 * With a `sinceSha`, the walk starts at HEAD with `includeChanges` and
 * stops when `sinceSha` is reached (exclusive range, matching `A..HEAD`),
 * keeping only commits whose changed files intersect the schema paths.
 *
 * @param repoRoot - The repository root
 * @param schemaPaths - Repository-relative schema paths (posix separators)
 * @param maxEntries - The maximum number of entries wanted
 * @param sinceSha - The exclusive lower bound commit sha, when set
 * @returns A promise resolving to the commits (newest first) and whether
 *   the history was truncated at `maxEntries`
 */
export const listSchemaCommits = async (
  repoRoot: string,
  schemaPaths: string[],
  maxEntries: number,
  sinceSha: string | undefined,
): Promise<{ commits: GitCommit[]; truncated: boolean }> => {
  const depth = maxEntries + 1;

  if (sinceSha === undefined) {
    // Per-path walk (efficient: the walker filters by filepath and stops
    // at depth). Merge the per-path results.
    const perPath = await Promise.all(
      schemaPaths.map(async (path) => {
        return git.log({
          fs,
          dir: repoRoot,
          filepath: path,
          ref: "HEAD",
          depth,
          force: true,
        });
      }),
    );
    const byOid = new Map<string, GitCommit>();
    for (const commits of perPath) {
      for (const { oid, commit } of commits) {
        if (!byOid.has(oid)) {
          byOid.set(oid, {
            sha: oid,
            date: toIsoDate(
              commit.committer.timestamp,
              commit.committer.timezoneOffset,
            ),
          });
        }
      }
    }
    const all = [...byOid.values()].sort((a, b) => {
      // NOSONAR: S2871 — code-unit order is correct for ISO date strings.
      return compareCodeUnits(b.date, a.date);
    });
    return {
      commits: all.slice(0, depth),
      truncated: all.length > maxEntries,
    };
  }

  // Range walk: start at HEAD, include changed files, stop at sinceSha.
  // A generous walk bound prevents unbounded traversal on huge repos; the
  // caller can set `since` to narrow the range.
  const WALK_BOUND = 10_000;
  const walked = await git.log({
    fs,
    dir: repoRoot,
    ref: "HEAD",
    depth: WALK_BOUND,
    includeChanges: true,
  });
  const matching: GitCommit[] = [];
  let truncated = false;
  for (const { oid, commit } of walked) {
    if (oid === sinceSha) {
      break; // exclusive range: sinceSha..HEAD
    }
    const touched = (commit.changes ?? []).some((change) => {
      const changedPath = change[2];
      if (typeof changedPath !== "string") {
        return false;
      }
      return schemaPaths.some((p) => {
        return changedPath === p || changedPath.startsWith(`${p}/`);
      });
    });
    if (touched) {
      matching.push({
        sha: oid,
        date: toIsoDate(
          commit.committer.timestamp,
          commit.committer.timezoneOffset,
        ),
      });
      if (matching.length > maxEntries) {
        truncated = true;
        break;
      }
    }
  }
  return { commits: matching.slice(0, depth), truncated };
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

  const walkTree = async (treeOid: string, prefix: string): Promise<void> => {
    const { tree } = await git.readTree({ fs, dir: repoRoot, oid: treeOid });
    for (const entry of tree) {
      const entryPath = prefix === "" ? entry.path : `${prefix}/${entry.path}`;
      if (entry.type === "tree") {
        await walkTree(entry.oid, entryPath);
      } else if (entry.type === "blob") {
        if (
          schemaPaths.some((p) => {
            return entryPath === p || entryPath.startsWith(`${p}/`);
          })
        ) {
          result.push({ path: entryPath, oid: entry.oid });
        }
      }
      // "commit" entries (submodules) are skipped.
    }
  };

  await walkTree(commit.commit.tree, "");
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
