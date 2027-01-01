/**
 * Tag labelling of the git source: lists the repository tags by commit,
 * orders them so the preferred label comes first, hashes the tag list for
 * the cache key, and computes the label of a changelog entry.
 *
 * @module
 */

import { createHash } from "node:crypto";

import { compareCodeUnits } from "@graphql-markdown/utils";

import { listTagRefs } from "./adapter.ts";
import { dateOnly } from "../entry/dates.ts";
import type { GitCommit, GitContext } from "../types.ts";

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
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to a map of commit sha to its tag names,
 *   sorted so the first name is the preferred label (see {@link compareTagNames})
 */
export const listTagsByCommit = async (
  repoRoot: string,
  cache: object,
): Promise<Map<string, string[]>> => {
  const tags = await listTagRefs(repoRoot, cache);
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
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to the hex hash of the tag list
 */
export const hashTagRefs = async (
  repoRoot: string,
  cache: object,
): Promise<string> => {
  const tags = await listTagRefs(repoRoot, cache);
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
 * Computes the label of an entry: the first tag pointing at the commit in
 * `tags` mode (falling back to the commit date), the commit date in `dates`
 * mode.
 *
 * @param ctx - The git context
 * @param commit - The commit the entry belongs to
 * @param tagsByCommit - The repository tags, mapped by target commit
 * @returns The entry label
 */
export const computeLabel = (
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
