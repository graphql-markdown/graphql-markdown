/**
 * Snapshot directory resolution and the project-directory guards that keep
 * an untrusted `changelog.file` inside the project.
 *
 * @module
 */

import { realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";

import type { ChangelogConfig } from "@graphql-markdown/types";

import { isUpwardRelative } from "./paths.ts";
import { DEFAULT_SNAPSHOT_DIR } from "./snapshot.ts";

/** Instance id of the default project, which keeps the unsuffixed directory. */
const DEFAULT_INSTANCE_ID = "default";

/** Characters allowed in the instance suffix of a snapshot directory. */
const UNSAFE_ID_CHARS = /[^A-Za-z0-9._-]/g;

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
 * Exported so entry points that write to the snapshot directory outside
 * `generateChangelog` (the CLI's `changelog update` command) apply the same
 * project-directory guard against untrusted configuration sources.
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
 * Resolves the real path of a directory, or of its nearest existing ancestor
 * when it does not exist yet (the snapshot directory is created on first
 * update), so symlinks anywhere along the path are followed.
 *
 * @param path - The absolute path to resolve
 * @returns The real path of the path or of its nearest existing ancestor
 */
const realpathOfNearestAncestor = async (path: string): Promise<string> => {
  let current = path;
  for (;;) {
    try {
      return await realpath(current);
    } catch {
      const parent = dirname(current);
      if (parent === current) {
        return current;
      }
      current = parent;
    }
  }
};

/**
 * Asserts that an untrusted snapshot directory stays inside the project: it
 * must not escape lexically (`..` traversal, absolute path) nor through a
 * symlink (its real path, or that of its nearest existing ancestor, must be
 * inside the real path of the project directory).
 *
 * Exported so the CLI's `changelog update` command applies the same guard
 * as `generateChangelog`. Callers skip it for trusted configuration sources.
 *
 * @param cwd - The project directory (absolute)
 * @param dir - The resolved snapshot directory (absolute)
 * @param file - The configured `changelog.file`, used in the error message
 * @throws Error if the directory escapes the project directory
 */
export const assertSnapshotDirInside = async (
  cwd: string,
  dir: string,
  file: string = dir,
): Promise<void> => {
  if (
    !isWithinDirectory(cwd, dir) ||
    !isWithinDirectory(
      await realpathOfNearestAncestor(cwd),
      await realpathOfNearestAncestor(dir),
    )
  ) {
    throw new Error(
      `Invalid "changelog.file" ${JSON.stringify(file)}: the snapshot directory must stay inside the project directory (use a relative path without ".." traversal, and no symlink leaving the project). Absolute paths outside the project are only allowed from a trusted configuration source.`,
    );
  }
};

/**
 * Resolves the snapshot directory, rejecting escapes from untrusted sources.
 *
 * An untrusted configuration source (e.g. a `.graphqlrc.yml` data file) must
 * not point the snapshot directory outside the project: no `..` traversal, no
 * absolute paths escaping the project directory, no symlinks leaving it.
 * Trusted sources (JS config files, `runtime.trusted`) may use any path.
 *
 * @param config - The normalized changelog configuration.
 * @param cwd - The project directory.
 * @param trusted - Whether the configuration source is trusted.
 * @param instanceId - The project instance id, selecting the default directory.
 * @returns A promise resolving to the absolute snapshot directory.
 * @throws Error if an untrusted source points outside the project directory.
 */
export const resolveSnapshotDir = async (
  config: ChangelogConfig,
  cwd: string,
  trusted: boolean,
  instanceId?: string,
): Promise<string> => {
  const file = config.file ?? defaultSnapshotDir(instanceId);
  // `resolve` keeps an absolute `changelog.file` as-is.
  const dir = resolve(cwd, file);
  if (!trusted) {
    await assertSnapshotDirInside(cwd, dir, file);
  }
  return dir;
};
