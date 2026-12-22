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
 * Computes the release membership of every commit reachable from HEAD.
 *
 * Tags are ordered by their position in git's own log order from HEAD
 * (never by name or date). A commit belongs to the earliest (oldest) tagged
 * commit that has it in its history; commits after the newest tag have no
 * release. Tags not reachable from HEAD are ignored. With several tags on
 * one commit, the preferred one wins (the same pick as the entry label).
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
  // For each commit: the position of the oldest tagged commit whose history
  // contains it (itself included). Descendants come before ancestors in the
  // log order, so one pass pushes the value down to the parents.
  const oldestTagged = new Map<string, number>();
  let latestTaggedPosition: number | undefined;
  for (const [index, entry] of walked.entries()) {
    let best = oldestTagged.get(entry.oid);
    if (tagsByCommit.has(entry.oid)) {
      best = Math.max(best ?? index, index);
      latestTaggedPosition ??= index;
    }
    if (best === undefined) {
      continue;
    }
    oldestTagged.set(entry.oid, best);
    for (const parent of entry.commit.parent) {
      oldestTagged.set(parent, Math.max(oldestTagged.get(parent) ?? 0, best));
    }
  }
  const releaseByCommit = new Map<string, string>();
  for (const [sha, taggedPosition] of oldestTagged) {
    const taggedSha = walked.at(taggedPosition)?.oid;
    const name =
      taggedSha === undefined ? undefined : tagsByCommit.get(taggedSha)?.[0];
    if (name !== undefined) {
      releaseByCommit.set(sha, name);
    }
  }
  const latestSha =
    latestTaggedPosition === undefined
      ? undefined
      : walked.at(latestTaggedPosition)?.oid;
  return {
    releaseByCommit,
    latestRelease:
      latestSha === undefined ? undefined : tagsByCommit.get(latestSha)?.[0],
    hasTags: latestTaggedPosition !== undefined,
  };
};
