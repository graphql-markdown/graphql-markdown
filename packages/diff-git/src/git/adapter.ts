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
import { basename, dirname, isAbsolute, join, posix, resolve } from "node:path";

import git from "isomorphic-git";

import {
  GRAPHQL_FILE_PATTERN,
  MAX_SCHEMA_FILES,
  SchemaFileLimitError,
  MAX_TREE_DEPTH,
  isNonSchemaFileName,
  NON_SDL_SOURCE_PATTERN,
} from "../schema/files.ts";
import type { SchemaMatcher } from "../schema/matcher.ts";

/** Prefix of a symbolic ref, as written in a `HEAD` file. */
const SYMREF_PREFIX: string = "ref:";

/** File of a linked worktree's git directory naming the shared one. */
const COMMON_DIR_FILE: string = "commondir";

/** Folder of the shared git directory holding those of the linked worktrees. */
const WORKTREES_DIR: string = "worktrees";

/** Maximum number of symbolic refs followed to reach an object. */
const MAX_REF_DEPTH: number = 10;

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
 * Resolves the directory holding the objects and refs. A linked worktree has
 * its own git directory, whose `commondir` file points to the shared one.
 *
 * @param gitDir - The git directory of the working tree
 * @returns A promise resolving to the absolute shared git directory path
 */
const resolveCommonDir = async (gitDir: string): Promise<string> => {
  try {
    const content = await fs.promises.readFile(
      join(gitDir, COMMON_DIR_FILE),
      "utf8",
    );
    return resolve(gitDir, content.trim());
  } catch {
    // No `commondir` file: the git directory is the shared one.
    return gitDir;
  }
};

/**
 * Builds the options isomorphic-git needs to read the repository. It does not
 * follow `.git` pointer files, so it is given the shared git directory.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to the file system and git directory
 */
export const openRepository = async (
  repoRoot: string,
): Promise<{ fs: typeof fs; gitdir: string }> => {
  return { fs, gitdir: await resolveCommonDir(await resolveGitDir(repoRoot)) };
};

/**
 * Resolves a ref to an object sha. `HEAD` belongs to the working tree, so it
 * is read from its own git directory rather than from the shared one.
 *
 * @param repoRoot - The repository root
 * @param ref - The ref to resolve
 * @returns A promise resolving to the object sha
 */
const resolveRevision = async (
  repoRoot: string,
  ref: string,
): Promise<string> => {
  const repository = await openRepository(repoRoot);
  let target = ref;
  if (ref === "HEAD") {
    const head = await fs.promises.readFile(
      join(await resolveGitDir(repoRoot), "HEAD"),
      "utf8",
    );
    target = head.trim();
    if (!target.startsWith(SYMREF_PREFIX)) {
      return target;
    }
    target = target.slice(SYMREF_PREFIX.length).trim();
  }
  return git.resolveRef({ ...repository, ref: target, depth: MAX_REF_DEPTH });
};

/**
 * Tells whether the repository is a shallow clone. Checks for the `shallow`
 * file in the shared git directory (resolved through the `.git` pointer file
 * in worktrees and submodules).
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to `true` when the repo is a shallow clone
 */
export const isShallowClone = async (repoRoot: string): Promise<boolean> => {
  try {
    const { gitdir } = await openRepository(repoRoot);
    await access(join(gitdir, "shallow"));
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
export const isSafeRef = (ref: string): boolean => {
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
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to the commit sha
 * @throws Error when the ref cannot be resolved to a commit
 */
export const resolveCommitRef = async (
  repoRoot: string,
  ref: string,
  cache: object,
): Promise<string> => {
  if (!isSafeRef(ref)) {
    throw new Error(
      `Invalid ref "${ref}": expected a tag or a commit sha (dates are not supported).`,
    );
  }
  const repository = await openRepository(repoRoot);
  try {
    // Try as a ref first (branch, tag); fall back to expandOid for abbreviated shas.
    let oid: string;
    try {
      oid = await resolveRevision(repoRoot, ref);
    } catch {
      oid = await git.expandOid({ ...repository, oid: ref, cache });
    }
    // readCommit peels annotated tag objects to their target commit.
    const commit = await git.readCommit({ ...repository, oid, cache });
    return commit.oid;
  } catch {
    throw new Error(
      `Invalid ref "${ref}": expected a tag or a commit sha (dates are not supported).`,
    );
  }
};

/**
 * Tells whether a path exists.
 *
 * @param path - The path
 * @returns A promise resolving to `true` when it can be accessed
 */
const isPresent = async (path: string): Promise<boolean> => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};

/**
 * Resolves HEAD to a commit sha, equivalent to `git rev-parse HEAD`.
 *
 * @param repoRoot - The repository root
 * @returns A promise resolving to the HEAD commit sha
 * @throws Error when HEAD is unborn (empty repository), or when the git folder
 *   of the worktree is missing
 */
export const resolveHead = async (repoRoot: string): Promise<string> => {
  try {
    return await resolveRevision(repoRoot, "HEAD");
  } catch (error: unknown) {
    const gitDir = await resolveGitDir(repoRoot);
    if (!(await isPresent(gitDir))) {
      // A submodule points to a git folder too, under "modules".
      const missing =
        basename(dirname(gitDir)) === WORKTREES_DIR
          ? 'the git folder of this worktree is missing. Run "git worktree repair" in the main repository, or create the worktree again.'
          : "the git folder this repository points to is missing.";
      throw new Error(
        `The "git" changelog source could not resolve HEAD: ${missing}`,
        { cause: error },
      );
    }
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
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to the tag refs
 */
export const listTagRefs = async (
  repoRoot: string,
  cache: object,
): Promise<TagRef[]> => {
  const repository = await openRepository(repoRoot);
  const tagNames = await git.listTags({ ...repository });
  const tags: TagRef[] = [];
  for (const name of tagNames) {
    try {
      const objectName = await git.resolveRef({
        ...repository,
        ref: `refs/tags/${name}`,
      });
      // Peel annotated tags to their target commit.
      let target = objectName;
      try {
        const tag = await git.readTag({
          ...repository,
          oid: objectName,
          cache,
        });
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

/** Git tree entry mode of a symbolic link. */
const SYMLINK_MODE: string = "120000";

/**
 * What a schema location meets and the git source does not follow, or a
 * schema file.
 */
export interface SchemaBlob {
  path: string;
  oid: string;
  kind: "file" | "link" | "submodule";
}

/**
 * Tells how a tree entry is part of the schema, from its path only: a link is
 * not followed.
 *
 * @param entry - The entry, with its repository-relative path
 * @param matcher - The compiled schema paths
 * @returns The kind, or `undefined` when it is not part of the schema
 */
const classifyEntry = (
  entry: { type: string; mode: string; path: string },
  matcher: SchemaMatcher,
): SchemaBlob["kind"] | undefined => {
  if (entry.type === "commit") {
    return matcher.mayReach(entry.path) ? "submodule" : undefined;
  }
  const isLink = entry.mode === SYMLINK_MODE;
  if (isSchemaBlobPath(entry.path, matcher)) {
    return isLink ? "link" : "file";
  }
  const mayBeFolder =
    isLink && !isNonSchemaFileName(posix.basename(entry.path));
  return mayBeFolder && matcher.mayReach(entry.path) ? "link" : undefined;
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

/** A file of the schema paths that is in another schema format than SDL. */
export interface NonSdlFile {
  path: string;
  oid: string;
}

/**
 * Collects a file entry of a tree that is part of the schema, or tells that it
 * is in another schema format.
 *
 * @param result - The collected schema blobs
 * @param entry - The entry, with its repository-relative path
 * @param matcher - The compiled schema paths
 * @param onNonSdlFile - Told the file when it is in another schema format
 * @throws When the cap on schema files is exceeded
 */
const visitFileEntry = (
  result: SchemaBlob[],
  entry: { type: string; mode: string; path: string; oid: string },
  matcher: SchemaMatcher,
  onNonSdlFile?: (file: NonSdlFile) => void,
): void => {
  const { path, oid } = entry;
  const kind = classifyEntry(entry, matcher);
  if (kind !== undefined) {
    collectSchemaBlob(result, { path, oid, kind });
  } else if (NON_SDL_SOURCE_PATTERN.test(path) && matcher.matchesFile(path)) {
    onNonSdlFile?.({ path, oid });
  }
};

/**
 * Tells whether a tree holds a file.
 *
 * @param repoRoot - The repository root
 * @param oid - The root tree sha
 * @param filepath - The repository-relative path
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to `true` for an existing file
 */
const hasBlob = async (
  repoRoot: string,
  oid: string,
  filepath: string,
  cache: object,
): Promise<boolean> => {
  try {
    const repository = await openRepository(repoRoot);
    await git.readBlob({ ...repository, oid, filepath, cache });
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
 * links and submodules a location can select files through.
 *
 * @param repoRoot - The repository root
 * @param ref - The revision (commit sha or "HEAD")
 * @param matcher - The compiled schema paths
 * @param cache - isomorphic-git's object cache
 * @param onNonSdlFile - Told each file of the schema paths that is in another
 *   schema format, and therefore not listed
 * @returns A promise resolving to the {@link SchemaBlob} list
 */
export const listSchemaBlobsAtRef = async (
  repoRoot: string,
  ref: string,
  matcher: SchemaMatcher,
  cache: object,
  onNonSdlFile?: (file: NonSdlFile) => void,
): Promise<SchemaBlob[]> => {
  // Resolve the ref to a commit, then read its tree.
  const repository = await openRepository(repoRoot);
  const commitOid = await resolveRevision(repoRoot, ref);
  const commit = await git.readCommit({
    ...repository,
    oid: commitOid,
    cache,
  });
  const result: SchemaBlob[] = [];
  const revisionMatcher = await matcher.atRevision(async (path) => {
    return hasBlob(repoRoot, commit.commit.tree, path, cache);
  });

  const walkTree = async (
    treeOid: string,
    prefix: string,
    depth: number,
  ): Promise<void> => {
    if (depth > MAX_TREE_DEPTH) {
      return;
    }
    const { tree } = await git.readTree({ ...repository, oid: treeOid, cache });
    for (const entry of tree) {
      const entryPath = prefix === "" ? entry.path : `${prefix}/${entry.path}`;
      if (entry.type === "tree") {
        if (revisionMatcher.mayContain(entryPath)) {
          await walkTree(entry.oid, entryPath, depth + 1);
        }
      } else {
        const file = { ...entry, path: entryPath };
        visitFileEntry(result, file, revisionMatcher, onNonSdlFile);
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
 * @param cache - isomorphic-git's object cache
 * @returns A promise resolving to the blob content as a Uint8Array. It can be
 *   held by the cache, so it must not be modified
 */
export const readBlobContent = async (
  repoRoot: string,
  oid: string,
  cache: object,
): Promise<Uint8Array> => {
  const { blob } = await git.readBlob({
    ...(await openRepository(repoRoot)),
    oid,
    cache,
  });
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
  const { tree } = await git.readTree({
    ...(await openRepository(repoRoot)),
    oid,
    cache,
  });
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
