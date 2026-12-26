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
  SchemaFileLimitError,
  MAX_TREE_DEPTH,
} from "../schema/files.ts";
import { holdsSchemaFiles, SYMLINK_MODE } from "./links.ts";
import type { SchemaMatcher } from "../schema/matcher.ts";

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
 * Tells whether a blob path is a GraphQL file of the schema.
 *
 * @param entryPath - The repository-relative blob path
 * @param matcher - The compiled schema paths
 * @returns True when the blob is a schema file
 */
const isSchemaBlobPath = (
  entryPath: string,
  matcher: SchemaMatcher,
): boolean => {
  return GRAPHQL_FILE_PATTERN.test(entryPath) && matcher.matchesFile(entryPath);
};

/**
 * What a schema location meets and the git source does not follow, or a
 * schema file.
 */
export interface SchemaBlob {
  path: string;
  oid: string;
  kind: "file" | "linked-file" | "linked-folder" | "submodule";
}

/**
 * Tells how a tree entry is part of the schema.
 *
 * @param repoRoot - The repository root
 * @param rootOid - The root tree of the revision
 * @param entry - The entry, with its repository-relative path
 * @param matcher - The compiled schema paths
 * @returns A promise resolving to the kind, or `undefined` when it is not part
 *   of the schema
 */
const classifyEntry = async (
  repoRoot: string,
  rootOid: string,
  entry: { type: string; mode: string; path: string; oid: string },
  matcher: SchemaMatcher,
): Promise<SchemaBlob["kind"] | undefined> => {
  if (entry.type === "commit") {
    return matcher.mayReach(entry.path) ? "submodule" : undefined;
  }
  const isLink = entry.mode === SYMLINK_MODE;
  if (isSchemaBlobPath(entry.path, matcher)) {
    return isLink ? "linked-file" : "file";
  }
  return isLink &&
    matcher.mayReach(entry.path) &&
    (await holdsSchemaFiles({ repoRoot, rootOid, matcher }, entry))
    ? "linked-folder"
    : undefined;
};

/**
 * Appends a schema blob to the result, enforcing the file cap.
 *
 * @param result - The collected `{ path, oid }` pairs
 * @param entryPath - The blob path
 * @param oid - The blob sha
 * @throws When the cap on schema files is exceeded
 */
const collectSchemaBlob = (result: SchemaBlob[], blob: SchemaBlob): void => {
  if (result.length >= MAX_SCHEMA_FILES) {
    throw new SchemaFileLimitError();
  }
  result.push(blob);
};

/**
 * Tells whether a tree holds a file.
 *
 * @param repoRoot - The repository root
 * @param oid - The root tree sha
 * @param filepath - The repository-relative path
 * @returns A promise resolving to `true` for an existing file
 */
const hasBlob = async (
  repoRoot: string,
  oid: string,
  filepath: string,
): Promise<boolean> => {
  try {
    await git.readBlob({ fs, dir: repoRoot, oid, filepath });
    return true;
  } catch (error: unknown) {
    if (
      error instanceof git.Errors.NotFoundError ||
      error instanceof git.Errors.ObjectTypeError
    ) {
      return false;
    }
    throw error;
  }
};

/**
 * Lists the blob entries of the schema paths at a revision by walking the
 * tree, equivalent to `git ls-tree -r -z <ref> -- <paths>`. Also returns the
 * linked folders and submodules a location selects files through.
 *
 * @param repoRoot - The repository root
 * @param ref - The revision (commit sha or "HEAD")
 * @param matcher - The compiled schema paths
 * @returns A promise resolving to the {@link SchemaBlob} list
 */
export const listSchemaBlobsAtRef = async (
  repoRoot: string,
  ref: string,
  matcher: SchemaMatcher,
): Promise<SchemaBlob[]> => {
  // Resolve the ref to a commit, then read its tree.
  const commitOid = await git.resolveRef({
    fs,
    dir: repoRoot,
    ref,
    depth: 10,
  });
  const commit = await git.readCommit({ fs, dir: repoRoot, oid: commitOid });
  const result: SchemaBlob[] = [];
  const revisionMatcher = await matcher.atRevision(async (path) => {
    return hasBlob(repoRoot, commit.commit.tree, path);
  });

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
        if (revisionMatcher.mayContain(entryPath)) {
          await walkTree(entry.oid, entryPath, depth + 1);
        }
      } else {
        const found = { ...entry, path: entryPath };
        const kind = await classifyEntry(
          repoRoot,
          commit.commit.tree,
          found,
          revisionMatcher,
        );
        if (kind !== undefined) {
          collectSchemaBlob(result, { path: entryPath, oid: entry.oid, kind });
        }
      }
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

/** The type, mode and sha of a tree entry. */
interface TreeItem {
  type: string;
  mode: string;
  oid: string;
}

/**
 * Reads the entries of a tree by name; an absent tree has none.
 *
 * @param repoRoot - The repository root
 * @param oid - The tree sha, when the tree exists
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to the entries by name
 */
const readTreeEntries = async (
  repoRoot: string,
  oid: string | undefined,
  cache: object,
): Promise<Map<string, TreeItem>> => {
  if (oid === undefined) {
    return new Map<string, TreeItem>();
  }
  const { tree } = await git.readTree({ fs, dir: repoRoot, oid, cache });
  return new Map(
    tree.map((entry) => {
      const { type, mode, oid: entryOid } = entry;
      return [entry.path, { type, mode, oid: entryOid }] as const;
    }),
  );
};

/**
 * Gets the sha of a tree entry that is itself a tree.
 *
 * @param item - The tree entry, when present
 * @returns The tree sha, or `undefined`
 */
const subTreeOid = (item: TreeItem | undefined): string | undefined => {
  return item?.type === "tree" ? item.oid : undefined;
};

/**
 * Tells whether a tree entry is present and is not a tree.
 *
 * @param item - The tree entry, when present
 * @returns True for a file (or submodule) entry
 */
const isFileItem = (item: TreeItem | undefined): boolean => {
  return item !== undefined && item.type !== "tree";
};

/**
 * Tells whether a tree entry is a link or a submodule, which are not followed.
 *
 * @param item - The tree entry, when present
 * @returns True for a symbolic link or a submodule
 */
const isUnfollowedItem = (item: TreeItem | undefined): boolean => {
  return item?.type === "commit" || item?.mode === SYMLINK_MODE;
};

/**
 * Tells whether a tree entry is unchanged: the same content as a file or as a
 * link is not the same entry.
 *
 * @param previous - The entry before, when present
 * @param next - The entry after, when present
 * @returns True when neither the content nor the mode differs
 */
const isSameItem = (
  previous: TreeItem | undefined,
  next: TreeItem | undefined,
): boolean => {
  return previous?.oid === next?.oid && previous?.mode === next?.mode;
};

/**
 * Classifies the difference of one tree entry between two revisions.
 *
 * @param previous - The entry before, when present
 * @param next - The entry after, when present
 * @param entryPath - The repository-relative path of the entry
 * @param matcher - The compiled schema paths
 * @returns `"schema"` when a schema file differs, `"descend"` when the subtree
 *   has to be compared, `"none"` otherwise
 */
const classifyChange = (
  previous: TreeItem | undefined,
  next: TreeItem | undefined,
  entryPath: string,
  matcher: SchemaMatcher,
): "descend" | "none" | "schema" => {
  if (isSameItem(previous, next)) {
    return "none";
  }
  if ([previous, next].some(isUnfollowedItem) && matcher.mayReach(entryPath)) {
    return "schema";
  }
  const isFile = isFileItem(previous) || isFileItem(next);
  if (isFile && isSchemaBlobPath(entryPath, matcher)) {
    return "schema";
  }
  return matcher.mayContain(entryPath) ? "descend" : "none";
};

/**
 * Tells whether the schema files differ between two trees, similar to
 * `git diff-tree --quiet <before> <after> -- <paths>`. Identical subtrees are
 * not read.
 *
 * @param repoRoot - The repository root
 * @param trees - The tree shas to compare; `before` is unset for a root commit
 * @param matcher - The compiled schema paths
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to `true` when a schema file differs
 */
export const hasSchemaChange = async (
  repoRoot: string,
  trees: { before: string | undefined; after: string | undefined },
  matcher: SchemaMatcher,
  cache: object,
): Promise<boolean> => {
  const compareTrees = async (
    beforeOid: string | undefined,
    afterOid: string | undefined,
    prefix: string,
    depth: number,
  ): Promise<boolean> => {
    if (beforeOid === afterOid || depth > MAX_TREE_DEPTH) {
      return false;
    }
    const before = await readTreeEntries(repoRoot, beforeOid, cache);
    const after = await readTreeEntries(repoRoot, afterOid, cache);
    for (const name of new Set([...before.keys(), ...after.keys()])) {
      const entryPath = prefix === "" ? name : `${prefix}/${name}`;
      const previous = before.get(name);
      const next = after.get(name);
      const change = classifyChange(previous, next, entryPath, matcher);
      const changed =
        change === "schema" ||
        (change === "descend" &&
          (await compareTrees(
            subTreeOid(previous),
            subTreeOid(next),
            entryPath,
            depth + 1,
          )));
      if (changed) {
        return true;
      }
    }
    return false;
  };

  return compareTrees(trees.before, trees.after, "", 0);
};
