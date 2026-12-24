/**
 * Commit listing of the git source: walks the first-parent history from HEAD
 * and returns the commits changing the schema paths compared with their first
 * parent, newest first (never ordered by forgeable committer timestamps),
 * optionally bounded by a `since` commit. A merge commit carries the changes
 * of the branch it brings in.
 *
 * @module
 */

import * as fs from "node:fs";

import git from "isomorphic-git";

import { hasSchemaChange } from "./adapter.ts";
import type { GitCommit } from "../types.ts";

/** An entry of isomorphic-git's `readCommit` result. */
type CommitEntry = Awaited<ReturnType<typeof git.readCommit>>;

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

/** Bound of the first-parent walk and of the `since` history lookups. */
export const WALK_BOUND: number = 10_000;

/** Length of the abbreviated commit sha shown in messages. */
const SHORT_SHA_LENGTH = 7;

/** The commits to build changelog entries from. */
export interface SchemaCommits {
  /** The commits changing the schema, newest first, at most `maxEntries`. */
  commits: GitCommit[];
  /** Whether older commits were left out (entry cap or walk bound). */
  truncated: boolean;
  /**
   * The revision the oldest commit is compared against: where the walk
   * stopped. Unset when the walk reached the start of the history.
   */
  baselineSha: string | undefined;
}

/**
 * Converts a commit to a {@link GitCommit}. The committer timestamp is kept
 * for display only.
 *
 * @param entry - The commit
 * @returns The commit
 */
const toGitCommit = (entry: CommitEntry): GitCommit => {
  return {
    sha: entry.oid,
    date: toIsoDate(
      entry.commit.committer.timestamp,
      entry.commit.committer.timezoneOffset,
    ),
  };
};

/**
 * Reads a commit, returning `undefined` when it is absent from the object
 * database (the parent of the oldest commit of a shallow clone).
 *
 * @param repoRoot - The repository root
 * @param oid - The commit sha
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to the commit, when present
 */
const readCommitIfPresent = async (
  repoRoot: string,
  oid: string,
  cache: object,
): Promise<CommitEntry | undefined> => {
  try {
    return await git.readCommit({ fs, dir: repoRoot, oid, cache });
  } catch (error: unknown) {
    if (error instanceof git.Errors.NotFoundError) {
      return undefined;
    }
    throw error;
  }
};

/**
 * Lists the shas reachable from a revision, up to {@link WALK_BOUND}.
 *
 * @param repoRoot - The repository root
 * @param ref - The revision to walk from
 * @returns A promise resolving to the reachable shas
 */
const listReachable = async (
  repoRoot: string,
  ref: string,
): Promise<Set<string>> => {
  const walked = await git.log({ fs, dir: repoRoot, ref, depth: WALK_BOUND });
  return new Set(
    walked.map((entry) => {
      return entry.oid;
    }),
  );
};

/**
 * Lists the commits excluded from the `sinceSha..HEAD` range: `sinceSha` and
 * its history. Fails when the whole history of HEAD was walked without meeting
 * `sinceSha`: the range would be meaningless.
 *
 * @param repoRoot - The repository root
 * @param sinceSha - The `since` commit sha, when set
 * @returns A promise resolving to the excluded shas
 * @throws Error when `sinceSha` is not an ancestor of HEAD
 */
const listExcluded = async (
  repoRoot: string,
  sinceSha: string | undefined,
): Promise<Set<string>> => {
  if (sinceSha === undefined) {
    return new Set();
  }
  const fromHead = await listReachable(repoRoot, "HEAD");
  if (!fromHead.has(sinceSha) && fromHead.size < WALK_BOUND) {
    throw new Error(
      `The "changelog.since" commit ${sinceSha.slice(0, SHORT_SHA_LENGTH)} is not an ancestor of HEAD.`,
    );
  }
  return listReachable(repoRoot, sinceSha);
};

/**
 * Adds a commit to the list, unless the list is full.
 *
 * @param commits - The commits found so far
 * @param commit - The commit to add
 * @param maxEntries - The maximum number of commits
 * @param stop - Tells whether to end the walk once the commit is added
 * @returns A promise resolving to `true` when the walk ends here
 */
const endsWalk = async (
  commits: GitCommit[],
  commit: GitCommit,
  maxEntries: number,
  stop: ((commit: GitCommit) => Promise<boolean>) | undefined,
): Promise<boolean> => {
  if (commits.length >= maxEntries) {
    return true;
  }
  commits.push(commit);
  return (await stop?.(commit)) === true;
};

/**
 * Lists the first-parent commits of `sinceSha..HEAD` changing any of the
 * schema paths, newest first, similar to
 * `git log --first-parent --diff-merges=first-parent [sinceSha..HEAD] -- <paths>`.
 * Trees are only compared for commits inside the range and the entry cap.
 *
 * @param repoRoot - The repository root
 * @param schemaPaths - Repository-relative schema paths (posix separators)
 * @param maxEntries - The maximum number of entries wanted
 * @param sinceSha - The exclusive lower bound commit sha, when set
 * @param walkBound - The walk bound (defaults to {@link WALK_BOUND})
 * @param fromSha - The commit the walk starts at (defaults to `HEAD`)
 * @param stop - Called with each commit found; ends the walk, as truncated,
 *   when it resolves to `true`
 * @returns A promise resolving to the {@link SchemaCommits}
 */
export const listSchemaCommits = async (
  repoRoot: string,
  schemaPaths: string[],
  maxEntries: number,
  sinceSha: string | undefined,
  walkBound: number = WALK_BOUND,
  fromSha?: string,
  stop?: (commit: GitCommit) => Promise<boolean>,
): Promise<SchemaCommits> => {
  const excluded = await listExcluded(repoRoot, sinceSha);
  const cache = {};
  const commits: GitCommit[] = [];
  const startSha =
    fromSha ?? (await git.resolveRef({ fs, dir: repoRoot, ref: "HEAD" }));
  let entry = await readCommitIfPresent(repoRoot, startSha, cache);
  let walked = 0;
  while (entry !== undefined) {
    if (excluded.has(entry.oid)) {
      return { commits, truncated: false, baselineSha: entry.oid };
    }
    if (walked >= walkBound) {
      return { commits, truncated: true, baselineSha: entry.oid };
    }
    const parentSha = entry.commit.parent.at(0);
    const parent =
      parentSha === undefined
        ? undefined
        : await readCommitIfPresent(repoRoot, parentSha, cache);
    const changed = await hasSchemaChange(
      repoRoot,
      { before: parent?.commit.tree, after: entry.commit.tree },
      schemaPaths,
      cache,
    );
    if (
      changed &&
      (await endsWalk(commits, toGitCommit(entry), maxEntries, stop))
    ) {
      return { commits, truncated: true, baselineSha: entry.oid };
    }
    entry = parent;
    walked += 1;
  }
  return { commits, truncated: false, baselineSha: undefined };
};
