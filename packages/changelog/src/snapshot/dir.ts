/**
 * Snapshot directory resolution and the project-directory guards that keep
 * an untrusted `changelog.file` inside the project.
 *
 * @module
 */

import { lstat, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";

import type { ChangelogConfig } from "@graphql-markdown/types";
import { isUpwardRelative } from "@graphql-markdown/utils";

import { snapshotDirError } from "./errors.ts";
import { DEFAULT_SNAPSHOT_DIR } from "./source.ts";

/** Instance id of the default project, which keeps the unsuffixed directory. */
const DEFAULT_INSTANCE_ID = "default";

/** Characters allowed in the instance suffix of a snapshot directory. */
const UNSAFE_ID_CHARS = /[^A-Za-z0-9._-]/g;

/** Error codes of a path which does not exist (yet): its parent is checked. */
const MISSING_PATH_CODES: ReadonlySet<string> = new Set(["ENOENT", "ENOTDIR"]);

/** Error code of a link loop. */
const LINK_LOOP_CODE = "ELOOP";

/** Replacement for unsafe characters and for ids that are not a usable name. */
const ID_REPLACEMENT = "_";

/**
 * Default snapshot directory of a project instance, relative to the project
 * root, used when `changelog.file` is not set. Two instances (graphql-config
 * projects, Docusaurus plugin instances) must not share one directory.
 *
 * The default instance keeps `.graphql-markdown/changelog`; any other id gets
 * `.graphql-markdown/changelog-<id>`, with the id restricted to
 * `[A-Za-z0-9._-]` (other characters become `_`; an empty, `.` or `..` id
 * becomes `_`) so it cannot traverse out of the directory.
 *
 * @param instanceId - The project instance id, when known.
 * @returns The snapshot directory relative to the project root.
 */
export const defaultSnapshotDir = (instanceId?: string | null): string => {
  if (
    instanceId === undefined ||
    instanceId === null ||
    instanceId === DEFAULT_INSTANCE_ID
  ) {
    return DEFAULT_SNAPSHOT_DIR;
  }
  let safe = instanceId.replaceAll(UNSAFE_ID_CHARS, ID_REPLACEMENT);
  if (safe === "" || safe === "." || safe === "..") {
    safe = ID_REPLACEMENT;
  }
  return `${DEFAULT_SNAPSHOT_DIR}-${safe}`;
};

/**
 * Checks whether `candidate` stays inside `root` (the project directory):
 * the relative path from `root` to `candidate` must not escape upwards. A
 * name merely starting with two dots (e.g. a directory named `..config`)
 * stays inside; only a real `..` segment escapes.
 *
 * @param root - The project directory (absolute)
 * @param candidate - The path to check (absolute)
 * @returns `true` when `candidate` is `root` itself or inside it
 */
export const isWithinDirectory = (root: string, candidate: string): boolean => {
  const rel = relative(root, candidate);
  return rel === "" || (!isUpwardRelative(rel) && !isAbsolute(rel));
};

/**
 * Tells whether `path` is itself a symbolic link, resolvable or not.
 *
 * @param path - The absolute path to inspect
 * @returns `false` when it is not a link, or cannot be inspected (missing)
 */
const isSymbolicLink = async (path: string): Promise<boolean> => {
  try {
    return (await lstat(path)).isSymbolicLink();
  } catch {
    return false;
  }
};

/**
 * Tells whether an unresolved path can be checked from its parent instead.
 *
 * @param path - The absolute path which could not be resolved
 * @param error - The error of its resolution
 * @returns `false` for a link which leads nowhere (dangling, or a loop)
 * @throws Error when the path cannot be inspected (e.g. permission denied):
 *   where it leads is unknown
 */
const canCheckParent = async (
  path: string,
  error: unknown,
): Promise<boolean> => {
  const code = (error as NodeJS.ErrnoException).code ?? "";
  if (code === LINK_LOOP_CODE) {
    return false;
  }
  if (!MISSING_PATH_CODES.has(code)) {
    throw error;
  }
  return !(await isSymbolicLink(path));
};

/**
 * Resolves the real path of a directory, or of its nearest existing ancestor
 * when it does not exist yet (the snapshot directory is created on first
 * update), so symlinks anywhere along the path are followed.
 *
 * A link which cannot be resolved (dangling, or a loop) is not skipped over:
 * where it leads is unknown.
 *
 * @param path - The absolute path to resolve
 * @returns The real path of the path or of its nearest existing ancestor, or
 *   `undefined` when an unresolvable link is on the way
 * @throws Error when the path cannot be inspected (e.g. permission denied):
 *   where it leads is unknown
 */
const realpathOfNearestAncestor = async (
  path: string,
): Promise<string | undefined> => {
  let current = path;
  for (;;) {
    try {
      return await realpath(current);
    } catch (error: unknown) {
      if (!(await canCheckParent(current, error))) {
        return undefined;
      }
      const parent = dirname(current);
      if (parent === current) {
        return current;
      }
      current = parent;
    }
  }
};

/**
 * Tells whether `dir` stays inside `cwd`, both lexically and once their links
 * are resolved.
 *
 * @param cwd - The project directory (absolute)
 * @param dir - The directory to check (absolute)
 * @returns `false` when `dir` leaves the project or cannot be resolved
 */
const staysInside = async (cwd: string, dir: string): Promise<boolean> => {
  if (!isWithinDirectory(cwd, dir)) {
    return false;
  }
  const root = await realpathOfNearestAncestor(cwd);
  const target = await realpathOfNearestAncestor(dir);
  return (
    root !== undefined &&
    target !== undefined &&
    isWithinDirectory(root, target)
  );
};

/**
 * Builds the error of a snapshot directory which is not inside the project.
 * The advice keeps the existing history: the folder moves with its files.
 *
 * @param cwd - The project directory (absolute)
 * @param dir - The resolved snapshot directory (absolute)
 * @param file - The configured `changelog.file`, or `undefined` for the
 *   default directory
 * @returns The error
 */
const outsideError = (cwd: string, dir: string, file?: string): Error => {
  const replaceLink =
    "Replace the link by the real folder, with its files, so that the history is kept.";
  if (file === undefined) {
    return new Error(
      `Invalid snapshot directory ${JSON.stringify(relative(cwd, dir))}: the default snapshot directory must stay inside the project directory, but a link leads outside it or nowhere. ${replaceLink}`,
    );
  }
  // A path inside the project is only refused because of a link.
  const advice = isWithinDirectory(cwd, dir)
    ? `but a link leads outside it or nowhere. ${replaceLink}`
    : 'but the path leads outside it. Move the existing snapshot folder into the project, and set "changelog.file" to it.';
  return new Error(
    `Invalid "changelog.file" ${JSON.stringify(file)}: the snapshot directory must stay inside the project directory, ${advice} Absolute paths outside the project are only allowed from a trusted configuration source.`,
  );
};

/**
 * Asserts that a snapshot directory stays inside the project: it must not
 * escape lexically (`..` traversal, absolute path) nor through a symlink (its
 * real path, or that of its nearest existing ancestor, must be inside the real
 * path of the project directory). A dangling link or a link loop is rejected.
 *
 * @param cwd - The project directory (absolute)
 * @param dir - The resolved snapshot directory (absolute)
 * @param file - The configured `changelog.file`, or `undefined` for the
 *   default directory; selects the error message
 * @throws Error if the directory escapes the project directory
 */
export const assertSnapshotDirInside = async (
  cwd: string,
  dir: string,
  file?: string,
): Promise<void> => {
  const inside = await staysInside(cwd, dir).catch((error: unknown) => {
    throw snapshotDirError(dir, "read", error, cwd);
  });
  if (!inside) {
    throw outsideError(cwd, dir, file);
  }
};

/**
 * Resolves the snapshot directory, shared by the documentation generation and
 * the CLI's `changelog update` command.
 *
 * The default directory (no `changelog.file`) must stay inside the project,
 * whatever the trust level: nobody chose to leave it, so a link leading out
 * is not followed. An explicit `changelog.file` must stay inside the project
 * when it comes from an untrusted configuration source (a GraphQL Config file
 * in any format); trusted sources (Docusaurus plugin options, options passed
 * in code, `runtime.trusted`) may use any path.
 *
 * @param config - The normalized changelog configuration.
 * @param cwd - The project directory.
 * @param trusted - Whether the configuration source is trusted.
 * @param instanceId - The project instance id, selecting the default directory.
 * @returns A promise resolving to the absolute snapshot directory.
 * @throws Error if the directory is outside the project and not allowed there.
 */
export const resolveSnapshotDir = async (
  config: ChangelogConfig,
  cwd: string,
  trusted: boolean,
  instanceId?: string,
): Promise<string> => {
  // `resolve` keeps an absolute `changelog.file` as-is.
  const dir = resolve(cwd, config.file ?? defaultSnapshotDir(instanceId));
  if (!trusted || config.file === undefined) {
    await assertSnapshotDirInside(cwd, dir, config.file);
  }
  return dir;
};
