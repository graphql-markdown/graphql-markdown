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
import { GRAPHQL_FILE_PATTERN } from "../schema/files.ts";
import type { SchemaMatcher } from "../schema/matcher.ts";

/** The options isomorphic-git reads the repository with. */
type Repository = Pick<Parameters<typeof git.readTree>[0], "fs" | "gitdir">;

/** Git tree entry mode of a symbolic link. */
export const SYMLINK_MODE: string = "120000";

/**
 * Links followed one after the other: a longer chain is a loop, read by
 * nothing.
 */
const MAX_LINK_HOPS: number = 10;

/**
 * A name ending like a file name: all that tells a linked file from a linked
 * folder when the revision does not hold the target.
 */
const FILE_EXTENSION: RegExp = /.\.[a-z][a-z0-9]{0,7}$/i;

/** The revision the links belong to. */
interface Revision {
  repository: Repository;
  rootOid: string;
  matcher: SchemaMatcher;
}

/** A tree entry, at the path it is seen at. */
interface SeenEntry {
  type: string;
  mode: string;
  path: string;
  oid: string;
}

/** A link met while walking a path. */
interface Link {
  path: string;
  oid: string;
  /** The segments of the path after the link. */
  rest: string[];
}

/**
 * What a path leads to: a folder of the revision, a file, nothing, or
 * something `"unknown"`, outside the repository or in a submodule.
 */
interface Target {
  kind: "file" | "folder" | "none" | "unknown";
  /** The tree sha of a folder. */
  oid?: string;
}

/**
 * Walks a path of a revision, up to the first link on it.
 *
 * @param revision - The revision
 * @param path - A repository-relative path
 * @returns A promise resolving to the {@link Target}, or to the link
 */
const walkPath = async (
  { repository, rootOid }: Revision,
  path: string,
): Promise<Link | Target> => {
  if (path === ".") {
    return { kind: "folder", oid: rootOid };
  }
  const segments = path.replace(/\/$/, "").split("/");
  let treeOid = rootOid;
  for (const [index, segment] of segments.entries()) {
    const { tree } = await git.readTree({ ...repository, oid: treeOid });
    const entry = tree.find((candidate) => {
      return candidate.path === segment;
    });
    if (entry === undefined) {
      return { kind: "none" };
    }
    if (entry.type === "commit") {
      return { kind: "unknown" };
    }
    if (entry.mode === SYMLINK_MODE) {
      return {
        path: segments.slice(0, index + 1).join("/"),
        oid: entry.oid,
        rest: segments.slice(index + 1),
      };
    }
    if (entry.type !== "tree") {
      return { kind: index === segments.length - 1 ? "file" : "none" };
    }
    treeOid = entry.oid;
  }
  return { kind: "folder", oid: treeOid };
};

/**
 * Gets the path a link, followed by the rest of a path, points to.
 *
 * @param revision - The revision
 * @param link - The link
 * @returns A promise resolving to the path, or `undefined` when it leaves the
 *   repository
 */
const readLinkedPath = async (
  { repository }: Revision,
  { path, oid, rest }: Link,
): Promise<string | undefined> => {
  const { blob } = await git.readBlob({ ...repository, oid });
  const text = new TextDecoder().decode(blob);
  const target = posix.join(posix.dirname(path), text, ...rest);
  return posix.isAbsolute(text) || isUpwardRelative(target)
    ? undefined
    : target;
};

/**
 * Finds what a link leads to, following the links on the way.
 *
 * @param revision - The revision
 * @param link - The link
 * @returns A promise resolving to the {@link Target}
 */
const followLink = async (revision: Revision, link: Link): Promise<Target> => {
  let next = link;
  for (let hops = 0; hops < MAX_LINK_HOPS; hops++) {
    const path = await readLinkedPath(revision, next);
    if (path === undefined) {
      return { kind: "unknown" };
    }
    const step = await walkPath(revision, path);
    if ("kind" in step) {
      return step;
    }
    next = step;
  }
  return { kind: "none" };
};

/** A folder to look into, with the linked folders gone through. */
interface Folder {
  oid: string;
  depth: number;
}

/**
 * Gets the target folder of a link seen at a path, or tells that the schema
 * depends on it: a target the revision does not hold may be a folder.
 *
 * @param revision - The revision
 * @param entry - The link, with the path it is seen at
 * @param depth - The linked folders gone through so far
 * @returns A promise resolving to `true`, to the folder, or to `undefined`
 *   when there is nothing to read
 */
const openLink = async (
  revision: Revision,
  { path, oid }: SeenEntry,
  depth: number,
): Promise<Folder | true | undefined> => {
  if (depth >= MAX_LINK_HOPS || !revision.matcher.mayReach(path)) {
    return undefined;
  }
  const target = await followLink(revision, { path, oid, rest: [] });
  if (target.kind === "unknown") {
    return FILE_EXTENSION.test(posix.basename(path)) ? undefined : true;
  }
  return target.oid === undefined
    ? undefined
    : { oid: target.oid, depth: depth + 1 };
};

/**
 * Looks at an entry seen below a link.
 *
 * @param revision - The revision
 * @param entry - The entry, with the path it is seen at
 * @param depth - The linked folders gone through so far
 * @returns A promise resolving to `true` for a selected file or submodule, to
 *   the folder to look into, or to `undefined`
 */
const inspectEntry = async (
  revision: Revision,
  entry: SeenEntry,
  depth: number,
): Promise<Folder | true | undefined> => {
  const { matcher } = revision;
  const { type, mode, path, oid } = entry;
  if (type === "commit") {
    return matcher.mayReach(path) ? true : undefined;
  }
  if (type === "tree") {
    return matcher.mayContain(path) ? { oid, depth } : undefined;
  }
  if (GRAPHQL_FILE_PATTERN.test(path) && matcher.matchesFile(path)) {
    return true;
  }
  return mode === SYMLINK_MODE ? openLink(revision, entry, depth) : undefined;
};

/**
 * Tells whether the locations can select a file through a link: one of the
 * files of its target folder, or anything when the revision does not hold the
 * target and the link may be a folder. A submodule below the target counts.
 *
 * @param revision - The revision
 * @param link - The link, with the path it is seen at
 * @returns A promise resolving to `true` when the schema depends on the link
 */
export const holdsSchemaFiles = async (
  revision: Revision,
  link: SeenEntry,
): Promise<boolean> => {
  const { repository } = revision;
  // Entries still to look at, with the linked folders gone through.
  const pending: [SeenEntry, number][] = [[link, 0]];
  for (const [entry, depth] of pending) {
    const found = await inspectEntry(revision, entry, depth);
    if (found === true) {
      return true;
    }
    if (found !== undefined) {
      const { tree } = await git.readTree({ ...repository, oid: found.oid });
      for (const child of tree) {
        const path = `${entry.path}/${child.path}`;
        pending.push([{ ...child, path }, found.depth]);
      }
    }
  }
  return false;
};
