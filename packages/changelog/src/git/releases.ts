/**
 * Release membership of the git source: finds, for each commit reachable
 * from HEAD, the earliest tag whose history contains it, and the latest
 * reachable tag. One walk from HEAD, one pass over the commit graph.
 *
 * @module
 */

import * as fs from "node:fs";

import git from "isomorphic-git";

import { WALK_BOUND } from "./log.ts";
import { listTagsByCommit } from "./tags.ts";

/**
 * The release information of a repository, relative to HEAD.
 */
export interface ReleaseInfo {
  /** Maps a commit sha to the release (tag name) that first contains it. */
  releaseByCommit: Map<string, string>;
  /** The newest tag reachable from HEAD, when any. */
  latestRelease: string | undefined;
  /** Whether at least one tag is reachable from HEAD. */
  hasTags: boolean;
}

/**
 * Orders the walked commits topologically, descendants before ancestors
 * (Kahn's algorithm on the parent graph; parents outside the walked set are
 * ignored). Ties are broken by the position in the log, so the order is
 * deterministic and does not rely on committer timestamps.
 *
 * @param walked - The walked commits, in log order
 * @returns The commit shas, children before parents
 */
const orderChildrenFirst = (
  walked: { oid: string; commit: { parent: string[] } }[],
): string[] => {
  const position = new Map<string, number>();
  for (const [index, entry] of walked.entries()) {
    if (!position.has(entry.oid)) {
      position.set(entry.oid, index);
    }
  }
  const parentsOf = new Map<string, string[]>();
  const pendingChildren = new Map<string, number>();
  for (const sha of position.keys()) {
    pendingChildren.set(sha, 0);
  }
  for (const entry of walked) {
    if (parentsOf.has(entry.oid)) {
      continue;
    }
    const parents = [...new Set(entry.commit.parent)].filter((parent) => {
      return position.has(parent);
    });
    parentsOf.set(entry.oid, parents);
    for (const parent of parents) {
      pendingChildren.set(parent, (pendingChildren.get(parent) ?? 0) + 1);
    }
  }
  const byPosition = (a: string, b: string): number => {
    return (position.get(b) ?? 0) - (position.get(a) ?? 0);
  };
  // Ready commits sorted so the smallest log position is popped last.
  const ready = [...pendingChildren]
    .filter(([, count]) => {
      return count === 0;
    })
    .map(([sha]) => {
      return sha;
    })
    .sort(byPosition);
  const order: string[] = [];
  for (let sha = ready.pop(); sha !== undefined; sha = ready.pop()) {
    order.push(sha);
    for (const parent of parentsOf.get(sha) ?? []) {
      const left = (pendingChildren.get(parent) ?? 1) - 1;
      pendingChildren.set(parent, left);
      if (left === 0) {
        ready.push(parent);
        ready.sort(byPosition);
      }
    }
  }
  return order;
};

/**
 * Computes the release membership of every commit reachable from HEAD.
 *
 * Tagged commits are ranked by a topological order of the walked history
 * (ancestors first), never by name, date or committer timestamp. A commit
 * belongs to the earliest tag by ancestry: the lowest-ranked tagged commit
 * that has it in its history (itself included). Tagged tips unrelated by
 * ancestry (divergent branches) are decided by the deterministic order
 * (log position). Commits after the newest tag have no release, and tags
 * not reachable from HEAD are ignored. With several tags on one commit, the
 * preferred one wins (the same pick as the entry label). `latestRelease` is
 * the tag of the highest-ranked tagged commit.
 *
 * Only `walkBound` commits are walked from HEAD: commits whose history is
 * cut by the bound get no release for tags beyond the bound, and tags
 * outside the walked set are not seen.
 *
 * @param repoRoot - The repository root
 * @param walkBound - The maximum number of commits walked from HEAD
 * @returns A promise resolving to the {@link ReleaseInfo}
 */
export const computeReleaseInfo = async (
  repoRoot: string,
  walkBound: number = WALK_BOUND,
): Promise<ReleaseInfo> => {
  const [walked, tagsByCommit] = await Promise.all([
    git.log({ fs, dir: repoRoot, ref: "HEAD", depth: walkBound, force: true }),
    listTagsByCommit(repoRoot),
  ]);
  const childrenFirst = orderChildrenFirst(walked);
  const walkedShas = new Set(childrenFirst);
  const parentsOf = new Map<string, string[]>();
  for (const entry of walked) {
    parentsOf.set(
      entry.oid,
      entry.commit.parent.filter((parent) => {
        return walkedShas.has(parent);
      }),
    );
  }
  // Rank of a tagged commit: 0 is the earliest (ancestors first).
  const lastIndex = childrenFirst.length - 1;
  const earliestRank = new Map<string, number>();
  let latestTaggedSha: string | undefined;
  const releaseByCommit = new Map<string, string>();
  const rankToSha = new Map<number, string>();
  for (const [index, sha] of childrenFirst.entries()) {
    const own = tagsByCommit.has(sha) ? lastIndex - index : undefined;
    if (own !== undefined) {
      latestTaggedSha ??= sha;
      rankToSha.set(own, sha);
    }
    const inherited = earliestRank.get(sha);
    const rank =
      own === undefined || (inherited !== undefined && inherited < own)
        ? inherited
        : own;
    if (rank === undefined) {
      continue;
    }
    earliestRank.set(sha, rank);
    for (const parent of parentsOf.get(sha) ?? []) {
      const known = earliestRank.get(parent);
      if (known === undefined || rank < known) {
        earliestRank.set(parent, rank);
      }
    }
  }
  for (const [sha, rank] of earliestRank) {
    const taggedSha = rankToSha.get(rank);
    const name =
      taggedSha === undefined ? undefined : tagsByCommit.get(taggedSha)?.[0];
    if (name !== undefined) {
      releaseByCommit.set(sha, name);
    }
  }
  return {
    releaseByCommit,
    latestRelease:
      latestTaggedSha === undefined
        ? undefined
        : tagsByCommit.get(latestTaggedSha)?.[0],
    hasTags: latestTaggedSha !== undefined,
  };
};
