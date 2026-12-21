/**
 * Safe storage helpers: folder safety checks ("safe", "tightened", "unsafe")
 * and atomic file writes, shared by the diff modules for their reference
 * storage. Schema agnostic.
 *
 * @module \@graphql-markdown/utils/safe-storage
 */

import {
  chmod,
  lstat,
  mkdir,
  readdir,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import type { Stats } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { randomBytes } from "node:crypto";

/**
 * Number of random bytes in the atomic-write tmp-file suffix: 12 hex
 * characters, enough to prevent collisions between concurrent runs sharing
 * the same pid namespace (e.g. containers on one host).
 */
const TMP_FILE_RANDOM_SUFFIX_BYTES = 6;

/**
 * Explains why a folder cannot hold the reference safely.
 *
 * @param stats - The `lstat` result of the folder
 * @returns The reason, or `undefined` when the folder is safe
 */
// Group-write and other-write bits: either one lets another user alter the cache.
const GROUP_OTHER_WRITE_MODE = 0o022;
// Sticky bit (S_ISVTX): on a world-writable folder (e.g. the OS temp folder),
// only the owner of an entry can rename or delete it, so others cannot swap
// our folders.
const STICKY_MODE = 0o1000;
// Owner-only access (rwx------) so no other user can read or tamper with the cache.
const PRIVATE_DIR_MODE = 0o700;

const LOOSE_PERMISSIONS = "it is writable by other users";

const getUnsafeReason = (stats: Stats): string | undefined => {
  if (stats.isSymbolicLink()) {
    return "it is a symbolic link";
  }
  if (!stats.isDirectory()) {
    return "it is not a directory";
  }
  const uid = process.getuid?.();
  if (uid === undefined) {
    return undefined;
  }
  if (stats.uid !== uid) {
    return "it is owned by another user";
  }
  if ((stats.mode & GROUP_OTHER_WRITE_MODE) !== 0) {
    return LOOSE_PERMISSIONS;
  }
  return undefined;
};

/**
 * Checks the cache root, the outermost folder of the default hierarchy (e.g.
 * the user cache folder or the OS temp folder). It is shared infrastructure,
 * not tool-owned: it is validated but never tightened, and its ownership is
 * not checked (the OS temp folder is root-owned). A world-writable cache root
 * is acceptable only when the sticky bit stops others from renaming our entries.
 *
 * @param stats - The `lstat` result of the cache root folder
 * @returns The reason, or `undefined` when the cache root is acceptable
 */
const getCacheRootUnsafeReason = (stats: Stats): string | undefined => {
  if (stats.isSymbolicLink()) {
    return "it is a symbolic link";
  }
  if (!stats.isDirectory()) {
    return "it is not a directory";
  }
  if (
    (stats.mode & GROUP_OTHER_WRITE_MODE) !== 0 &&
    (stats.mode & STICKY_MODE) === 0
  ) {
    return "it is writable by other users without the sticky bit";
  }
  return undefined;
};

/**
 * Outcome of the folder safety check performed by {@link ensureSafeDir}:
 * - `safe`: the folder can be trusted to hold the reference.
 * - `tightened`: the folder had loose permissions and was tightened to
 *   owner-only access; its previous content must not be trusted.
 * - `unsafe`: the folder must neither be read nor written.
 *
 * Shared by the diff modules (e.g. `@graphql-markdown/diff`,
 * `@graphql-markdown/diff-inspector`) for their reference storage.
 */
export type DirSafety = "safe" | "tightened" | "unsafe";

interface Inspection {
  reason?: string;
  tightened: boolean;
}

/**
 * Inspects a folder. One we own that is writable by others (it existed before us,
 * as our own folders are created 0o700) is tightened to 0o700 and inspected again.
 * A failing `chmod` rejects, which the caller turns into a refusal.
 *
 * Only folders within the tool's own cache hierarchy are tightened: the cache
 * root (shared infrastructure) is validated by the caller and never passed here
 * with `allowChmod` set. When `allowChmod` is false, loose permissions are
 * reported as unsafe instead of being tightened.
 *
 * @param dir - The folder to inspect
 * @param allowChmod - Whether this folder may be tightened (tool-owned folders only)
 * @returns The reason the folder is unsafe (if any) and whether it had to be tightened
 */
const inspectDir = async (
  dir: string,
  allowChmod: boolean,
): Promise<Inspection> => {
  const reason = getUnsafeReason(await lstat(dir));
  if (reason !== LOOSE_PERMISSIONS) {
    return { reason, tightened: false };
  }
  if (!allowChmod) {
    return { reason, tightened: false };
  }
  // Re-check immediately before chmod: between the first lstat and the chmod,
  // an attacker could have swapped the folder for a symlink, and chmod follows
  // symlinks. Skip the chmod when the path is now a symlink (defense-in-depth
  // for misconfigured environments; the parent-trust ordering already makes
  // this window hard to hit).
  const preChmodStats = await lstat(dir);
  if (preChmodStats.isSymbolicLink()) {
    return { reason: "it is a symbolic link", tightened: false };
  }
  await chmod(dir, PRIVATE_DIR_MODE);
  return { reason: getUnsafeReason(await lstat(dir)), tightened: true };
};

/**
 * Basename of the tool-owned cache folder: `graphql-markdown` or
 * `graphql-markdown-<uid>`. The checked hierarchy is anchored on it, so
 * folders at any depth below it (e.g. the changelog's extra `changelog`
 * level) are checked with the correct per-level rules.
 */
const TOOL_BASE = /^graphql-markdown(-\d+)?$/;

/**
 * Checks the default folder `<root>/graphql-markdown[-uid]/diff/<id>` (or any
 * deeper folder below the tool-owned base, e.g. `.../diff/<id>/changelog`),
 * from the outermost level inwards: a folder is inspected (and tightened) only
 * once its parent is trusted, so nobody else can swap it between `lstat` and
 * `chmod`. The hierarchy is anchored on the tool-owned base folder: its parent
 * is the cache root (the user cache folder or the sticky OS temp folder), which
 * is validated but never tightened, as it is shared infrastructure the tool
 * does not own. Every level below the cache root is part of the tool's own
 * cache hierarchy and is tightened when found with loose permissions. When the
 * path is not anchored on the tool-owned base (e.g. a relative folder resolving
 * into the cwd), the walk falls back to the fixed 4-level hierarchy.
 *
 * Log messages identify a failing level by its basename only, so absolute paths
 * are not disclosed in logs.
 *
 * @param dir - The folder holding the reference (absolute)
 * @param allowChmod - Whether inner levels may be tightened; false for paths
 *   that do not look like the tool's own cache hierarchy (e.g. a single-segment
 *   relative folder resolving into the cwd)
 * @returns The safety outcome, with the reason when unsafe
 */
const checkDirs = async (
  dir: string,
  allowChmod: boolean = true,
): Promise<{ safety: DirSafety; reason?: string }> => {
  // Walk up from `dir` to the tool-owned base folder; its parent is the
  // cache root. Anchoring on the base (rather than a fixed depth) keeps the
  // per-level rules correct at any depth below it.
  const inner: string[] = [dir];
  let cur = dir;
  let baseFound = TOOL_BASE.test(basename(cur));
  while (!baseFound) {
    const parent = dirname(cur);
    if (parent === cur) {
      break; // filesystem root reached without finding the tool-owned base
    }
    inner.unshift(parent);
    cur = parent;
    baseFound = TOOL_BASE.test(basename(cur));
  }
  const levels = baseFound
    ? [dirname(cur), ...inner]
    : [
        dirname(dirname(dirname(dir))),
        dirname(dirname(dir)),
        dirname(dir),
        dir,
      ];
  let tightened = false;
  for (const [index, level] of levels.entries()) {
    const inspection =
      index === 0
        ? {
            reason: getCacheRootUnsafeReason(await lstat(level)),
            tightened: false,
          }
        : await inspectDir(level, allowChmod);
    if (inspection.reason !== undefined) {
      return {
        safety: "unsafe",
        reason: `"${basename(level)}": ${inspection.reason}`,
      };
    }
    tightened ||= inspection.tightened;
  }
  return { safety: tightened ? "tightened" : "safe" };
};

const unlinkIfExists = async (file: string): Promise<void> => {
  try {
    await unlink(file);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
};

/**
 * Deletes the reference files, and the leftovers of an atomic write, from a folder that
 * had to be tightened: someone else may have planted them, and the "tightened" outcome
 * is not stored anywhere, so a later run must not find anything to trust.
 * Rejects when a file cannot be deleted (other than because it is absent).
 *
 * @param dir - The folder holding the reference
 * @param referenceFiles - Names of the reference files held by the folder
 */
const clearReferences = async (
  dir: string,
  referenceFiles: readonly string[],
): Promise<void> => {
  const leftovers = (await readdir(dir)).filter((name) => {
    return name.endsWith(".tmp");
  });
  await Promise.all(
    [...referenceFiles, ...leftovers].map(async (name) => {
      return unlinkIfExists(join(dir, name));
    }),
  );
};

/**
 * Options of {@link ensureSafeDir}.
 */
export interface EnsureSafeDirOptions {
  /** Names of the reference files to delete when the folder had to be tightened. */
  referenceFiles?: readonly string[];
  /** Called with the reason when the folder is unsafe (e.g. to log a warning). */
  onUnsafe?: (reason: string | undefined) => void;
}

/**
 * Creates the folder holding a reference (private to the user) and checks it can be trusted.
 * The checks only apply to the default folder: a folder set by the user is used as is.
 * - `safe`: the folder can be read and written.
 * - `tightened`: a folder had loose permissions, someone else may have planted content,
 *   so the existing reference must not be trusted; writing is fine (the atomic write replaces it).
 *
 * - `unsafe`: `options.onUnsafe` is called and the folder must neither be read nor written.
 *
 * @param dir - The folder holding the reference
 * @param isDefaultTmpDir - Whether `dir` is the default folder chosen by core
 * @param options - Reference files to clear when tightened, and the unsafe callback
 * @returns A promise resolving to the safety outcome
 */
export const ensureSafeDir = async (
  dir: string,
  isDefaultTmpDir: boolean = false,
  options: EnsureSafeDirOptions = {},
): Promise<DirSafety> => {
  if (!isDefaultTmpDir) {
    return "safe";
  }
  // Resolve to an absolute path first: a relative `dir` would make the folder
  // walk reach the cwd and its ancestors, which the tool does not own.
  const absoluteDir = resolve(dir);
  // A single-segment relative `dir` (e.g. "output") resolves directly into the
  // cwd; the hierarchy is then not the tool's own cache hierarchy, so nothing
  // is tightened — loose folders are reported as unsafe instead.
  const allowChmod = isAbsolute(dir) || dir.includes("/") || dir.includes("\\");
  let result: { safety: DirSafety; reason?: string };
  try {
    await mkdir(absoluteDir, { recursive: true, mode: 0o700 });
    result = await checkDirs(absoluteDir, allowChmod);
    if (result.safety === "tightened") {
      await clearReferences(absoluteDir, options.referenceFiles ?? []);
    }
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    result = { safety: "unsafe", reason };
  }
  if (result.safety === "unsafe") {
    options.onUnsafe?.(result.reason);
  }
  return result.safety;
};

const removeQuietly = async (file: string): Promise<void> => {
  try {
    await unlink(file);
  } catch {
    // nothing to remove
  }
};

/**
 * Writes a file atomically: to a temporary file, then renamed into place.
 * The rename replaces a symbolic link instead of following it.
 *
 * @param file - The file location
 * @param content - The file content
 */
export const writeFileAtomically = async (
  file: string,
  content: string,
): Promise<void> => {
  // The random suffix prevents tmp-file collisions between concurrent runs
  // sharing the same pid namespace (e.g. containers on one host).
  const tmpFile = `${file}.${process.pid}.${randomBytes(TMP_FILE_RANDOM_SUFFIX_BYTES).toString("hex")}.tmp`;
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await removeQuietly(tmpFile);
  try {
    await writeFile(tmpFile, content, { flag: "wx" });
    await rename(tmpFile, file);
  } catch (error: unknown) {
    await removeQuietly(tmpFile);
    throw error;
  }
};
