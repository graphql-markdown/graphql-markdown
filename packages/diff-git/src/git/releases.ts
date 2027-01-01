/**
 * Release membership of the git source: finds, for each commit reachable
 * from HEAD, the earliest tag whose history contains it, and the latest
 * reachable tag. One walk from HEAD, one pass over the commit graph.
 *
 * @module
 */

import git from "isomorphic-git";

import { openRepository, resolveHead } from "./adapter.ts";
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

/** A walked commit, as returned by the log. */
interface WalkedCommit {
  oid: string;
  commit: { parent: string[] };
}

/** The walked commit graph: log positions and in-set parents by commit. */
interface WalkedGraph {
  position: Map<string, number>;
  parentsOf: Map<string, string[]>;
}

/**
 * Builds the walked graph. A repeated oid keeps its first entry; parents are
 * deduplicated and restricted to the walked set.
 *
 * @param walked - The walked commits, in log order
 * @returns The {@link WalkedGraph}
 */
const buildGraph = (walked: WalkedCommit[]): WalkedGraph => {
  const position = new Map<string, number>();
  for (const [index, entry] of walked.entries()) {
    if (!position.has(entry.oid)) {
      position.set(entry.oid, index);
    }
  }
  const parentsOf = new Map<string, string[]>();
  for (const entry of walked) {
    if (!parentsOf.has(entry.oid)) {
      const parents = [...new Set(entry.commit.parent)];
      parentsOf.set(
        entry.oid,
        parents.filter((parent) => {
          return position.has(parent);
        }),
      );
    }
  }
  return { position, parentsOf };
};

/**
 * Counts, for each walked commit, its children in the walked set.
 *
 * @param graph - The walked graph
 * @returns The number of children by commit sha
 */
const countChildren = (graph: WalkedGraph): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const sha of graph.position.keys()) {
    counts.set(sha, 0);
  }
  for (const parents of graph.parentsOf.values()) {
    for (const parent of parents) {
      counts.set(parent, (counts.get(parent) ?? 0) + 1);
    }
  }
  return counts;
};

/**
 * Inserts a sha into a list kept sorted by descending log position, so that
 * `pop()` takes the smallest position (binary search, no re-sort).
 *
 * @param ready - The sorted list, updated in place
 * @param sha - The commit sha to insert
 * @param position - The log position by commit sha
 */
const insertByPosition = (
  ready: string[],
  sha: string,
  position: Map<string, number>,
): void => {
  const target = position.get(sha) ?? 0;
  let low = 0;
  let high = ready.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((position.get(ready[mid]!) ?? 0) > target) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  ready.splice(low, 0, sha);
};

/**
 * Orders the walked commits topologically, descendants before ancestors
 * (Kahn's algorithm on the parent graph). Ties are broken by the position in
 * the log, so the order is deterministic and does not rely on committer
 * timestamps.
 *
 * @param graph - The walked graph
 * @returns The commit shas, children before parents
 */
const orderChildrenFirst = (graph: WalkedGraph): string[] => {
  const { position, parentsOf } = graph;
  const pending = countChildren(graph);
  const ready: string[] = [];
  for (const [sha, count] of pending) {
    if (count === 0) {
      insertByPosition(ready, sha, position);
    }
  }
  const order: string[] = [];
  while (ready.length > 0) {
    const sha = ready.pop()!;
    order.push(sha);
    for (const parent of parentsOf.get(sha) ?? []) {
      const left = (pending.get(parent) ?? 1) - 1;
      pending.set(parent, left);
      if (left === 0) {
        insertByPosition(ready, parent, position);
      }
    }
  }
  return order;
};

/**
 * Ranks the tagged commits: 0 is the earliest (ancestors first).
 *
 * @param order - The commit shas, children before parents
 * @param tagged - The shas of the tagged commits
 * @returns The rank by tagged commit sha
 */
const rankTagged = (
  order: string[],
  tagged: Map<string, string[]>,
): Map<string, number> => {
  const ranks = new Map<string, number>();
  for (const [index, sha] of order.entries()) {
    if (tagged.has(sha)) {
      ranks.set(sha, order.length - 1 - index);
    }
  }
  return ranks;
};

/**
 * Lowers the rank known for a commit when the candidate is smaller.
 *
 * @param ranks - The earliest ranks by commit sha
 * @param sha - The commit sha
 * @param rank - The candidate rank
 */
const lowerRank = (
  ranks: Map<string, number>,
  sha: string,
  rank: number,
): void => {
  const known = ranks.get(sha);
  if (known === undefined || rank < known) {
    ranks.set(sha, rank);
  }
};

/**
 * Propagates the earliest tagged rank from each commit to its parents,
 * walking children first.
 *
 * @param order - The commit shas, children before parents
 * @param graph - The walked graph
 * @param taggedRanks - The rank by tagged commit sha
 * @returns The earliest rank containing each commit
 */
const propagateRanks = (
  order: string[],
  graph: WalkedGraph,
  taggedRanks: Map<string, number>,
): Map<string, number> => {
  const earliest = new Map<string, number>();
  for (const sha of order) {
    const own = taggedRanks.get(sha);
    if (own !== undefined) {
      lowerRank(earliest, sha, own);
    }
    const rank = earliest.get(sha);
    if (rank === undefined) {
      continue;
    }
    for (const parent of graph.parentsOf.get(sha) ?? []) {
      lowerRank(earliest, parent, rank);
    }
  }
  return earliest;
};

/**
 * Walks the commits reachable from `HEAD`.
 *
 * @param repoRoot - The repository root
 * @param cache - isomorphic-git's object cache
 * @param walkBound - The maximum number of commits walked
 * @returns A promise resolving to the walked commits
 */
const walkHistory = async (
  repoRoot: string,
  cache: object,
  walkBound: number,
): ReturnType<typeof git.log> => {
  return git.log({
    ...(await openRepository(repoRoot)),
    ref: await resolveHead(repoRoot),
    depth: walkBound,
    force: true,
    cache,
  });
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
 * @param cache - isomorphic-git's object cache
 * @param walkBound - The maximum number of commits walked from HEAD
 * @returns A promise resolving to the {@link ReleaseInfo}
 */
export const computeReleaseInfo = async (
  repoRoot: string,
  cache: object,
  walkBound: number = WALK_BOUND,
): Promise<ReleaseInfo> => {
  const [walked, tagsByCommit] = await Promise.all([
    walkHistory(repoRoot, cache, walkBound),
    listTagsByCommit(repoRoot, cache),
  ]);
  const graph = buildGraph(walked);
  const order = orderChildrenFirst(graph);
  const taggedRanks = rankTagged(order, tagsByCommit);
  const shaByRank = new Map<number, string>();
  for (const [sha, rank] of taggedRanks) {
    shaByRank.set(rank, sha);
  }
  const releaseByCommit = new Map<string, string>();
  for (const [sha, rank] of propagateRanks(order, graph, taggedRanks)) {
    const name = tagsByCommit.get(shaByRank.get(rank) ?? "")?.[0];
    if (name !== undefined) {
      releaseByCommit.set(sha, name);
    }
  }
  const latestTaggedSha = order.find((sha) => {
    return taggedRanks.has(sha);
  });
  return {
    releaseByCommit,
    latestRelease: tagsByCommit.get(latestTaggedSha ?? "")?.[0],
    hasTags: latestTaggedSha !== undefined,
  };
};
