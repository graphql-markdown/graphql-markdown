/**
 * Commit listing of the git source: walks the history with isomorphic-git's
 * `log` and returns the commits touching the schema paths, newest first and
 * in ancestry order (never ordered by forgeable committer timestamps),
 * optionally bounded by a `since` commit.
 *
 * @module
 */

import * as fs from "node:fs";

import git from "isomorphic-git";

import type { GitCommit } from "../types.ts";

/** An entry of isomorphic-git's `log` result. */
type LogEntry = Awaited<ReturnType<typeof git.log>>[number];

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
export const WALK_BOUND: number = 10_000;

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
