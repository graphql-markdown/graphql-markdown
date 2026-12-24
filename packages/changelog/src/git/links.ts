/**
 * Targets of the symbolic links of a revision, looked up in its tree: the git
 * source follows none, yet a linked folder can hold schema files the loader
 * reads from disk.
 *
 * @module
 */

import { posix } from "node:path";

import git from "isomorphic-git";

import { isUpwardRelative } from "../paths.ts";

/** The options isomorphic-git reads the repository with. */
type Repository = Pick<Parameters<typeof git.readTree>[0], "fs" | "gitdir">;

/** Git tree entry mode of a symbolic link. */
export const SYMLINK_MODE: string = "120000";

/** Links followed from one entry: a longer chain is a loop, read by nothing. */
const MAX_LINK_HOPS: number = 10;

/**
 * Gets the path a link points to, relative to the repository root.
 *
 * @param repository - The repository
 * @param link - The path and blob sha of the link
 * @returns The target path, or `undefined` when it leaves the repository
 */
const readTarget = async (
  repository: Repository,
  { path, oid }: { path: string; oid: string },
): Promise<string | undefined> => {
  const { blob } = await git.readBlob({ ...repository, oid });
  const text = new TextDecoder().decode(blob);
  const target = posix.join(posix.dirname(path), text);
  return posix.isAbsolute(text) || isUpwardRelative(target)
    ? undefined
    : target;
};

/**
 * Tells whether a link of a revision may lead to a folder. A target outside
 * what the revision holds (outside the repository or in a submodule) may be
 * one; a missing target is not.
 *
 * @param repository - The repository
 * @param rootOid - The root tree of the revision
 * @param link - The path and blob sha of the link
 * @param hops - The links followed so far
 * @returns A promise resolving to `true` when files may be read through it
 */
export const leadsToFolder = async (
  repository: Repository,
  rootOid: string,
  link: { path: string; oid: string },
  hops: number = 0,
): Promise<boolean> => {
  if (hops >= MAX_LINK_HOPS) {
    return false;
  }
  const target = await readTarget(repository, link);
  if (target === undefined || target === ".") {
    return true;
  }
  const segments = target.replace(/\/$/, "").split("/");
  let treeOid = rootOid;
  for (const [index, segment] of segments.entries()) {
    const { tree } = await git.readTree({ ...repository, oid: treeOid });
    const entry = tree.find((candidate) => {
      return candidate.path === segment;
    });
    if (entry === undefined) {
      return false;
    }
    if (entry.type === "commit") {
      return true;
    }
    if (entry.mode === SYMLINK_MODE) {
      const path = segments.slice(0, index + 1).join("/");
      const rest = segments.slice(index + 1);
      // A link on the way: only its own target tells what is below it.
      return rest.length === 0
        ? leadsToFolder(repository, rootOid, { path, oid: entry.oid }, hops + 1)
        : true;
    }
    if (entry.type !== "tree") {
      return false;
    }
    treeOid = entry.oid;
  }
  return true;
};
