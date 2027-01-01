/**
 * Library of helper functions for handling files and folders.
 *
 * @packageDocumentation
 */

import {
  mkdir,
  readFile,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { dirname } from "node:path";

import type {
  EnsureDirOptions,
  OutputAdapter,
  PrettifyCallbackFunction,
} from "@graphql-markdown/types";

export { readFile, copyFile } from "node:fs/promises";

/**
 * Asynchronously check if a file or folder exists at the path location.
 *
 *
 * @param location - file or folder location.
 *
 * @example
 * ```js
 * import { fileExists } from '@graphql-markdown/utils/fs';
 *
 * await fileExists("./.temp/local")
 *
 * // Expected true if path is valid, false if not
 * ```
 *
 * @returns `true` if the path is valid, else `false` if not.
 *
 */
export const fileExists = async (location: string): Promise<boolean> => {
  try {
    const stats = await stat(location);
    return typeof stats === "object";
  } catch {
    return false;
  }
};

/**
 * Asynchronously create a folder structure if it does not exist.
 *
 *
 * @param location - folder structure in path format.
 *
 * @example
 * ```js
 * import { ensureDir } from '@graphql-markdown/utils/fs';
 *
 * await ensureDir("./.temp/local")
 *
 * // Creates both folders if they do not exists.
 * ```
 *
 */
export const ensureDir = async (
  location: string,
  options?: EnsureDirOptions,
): Promise<void> => {
  if (!(await fileExists(location))) {
    await mkdir(location, { recursive: true });
    return;
  }

  if (options?.forceEmpty === true) {
    await rm(location, { recursive: true });
    await ensureDir(location);
  }
};

/**
 * Asynchronously save a file with a string content at specified location in local FS.
 * Override the file content if the file already exists.
 * The function calls `ensureDir(dirname(location))` to create the folder structure if missing.
 *
 *
 * @param location - file location.
 * @param content - data to be written into the file (UTF-8 string).
 * @param prettify - optional callback function for prettifying the content.
 *
 * @example
 * ```js
 * import { saveFile } from '@graphql-markdown/utils/fs';
 *
 * await saveFile("./.temp/local.md", "foobar")
 *
 * // Created .temp folder if it does not exists, and save data into local.md
 * ```
 *
 * @returns `true` if the path is valid, else `false` if not.
 *
 */
export const saveFile = async (
  location: string,
  content: string,
  prettify?: PrettifyCallbackFunction,
): Promise<void> => {
  if (typeof prettify === "function") {
    content = (await prettify(content)) ?? content;
  }
  await ensureDir(dirname(location));
  await writeFile(location, content, "utf8");
};

/**
 * Owner-only access (rwx------) so no other user can read or tamper with the
 * folders created for private storage.
 */
export const PRIVATE_DIR_MODE = 0o700;

/**
 * Suffix of the temporary files created by {@link writeFileAtomically}.
 */
export const TMP_FILE_SUFFIX = ".tmp";

/**
 * Number of random bytes in the atomic-write tmp-file suffix: 12 hex
 * characters, enough to prevent collisions between concurrent runs sharing
 * the same pid namespace (e.g. containers on one host).
 */
const TMP_FILE_RANDOM_SUFFIX_BYTES = 6;

/**
 * Asynchronously removes a file; a missing file is not an error.
 *
 * @param file - file location.
 * @param options - `quiet` swallows every error instead of only the missing file one.
 */
export const removeFile = async (
  file: string,
  options: { quiet?: boolean } = {},
): Promise<void> => {
  try {
    await unlink(file);
  } catch (error: unknown) {
    if (
      options.quiet !== true &&
      (error as NodeJS.ErrnoException).code !== "ENOENT"
    ) {
      throw error;
    }
  }
};

/**
 * Writes a file atomically: to a temporary file, then renamed into place.
 * The rename replaces a symbolic link instead of following it. Missing parent
 * folders are created private to the user.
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
  const tmpFile = `${file}.${process.pid}.${randomBytes(TMP_FILE_RANDOM_SUFFIX_BYTES).toString("hex")}${TMP_FILE_SUFFIX}`;
  await mkdir(dirname(file), { recursive: true, mode: PRIVATE_DIR_MODE });
  await removeFile(tmpFile, { quiet: true });
  try {
    await writeFile(tmpFile, content, { flag: "wx" });
    await rename(tmpFile, file);
  } catch (error: unknown) {
    await removeFile(tmpFile, { quiet: true });
    throw error;
  }
};

/**
 * The default output destination: the local filesystem.
 *
 * Used whenever no custom `outputAdapter` is configured, so the out-of-the-box
 * behaviour is unchanged. Content arrives already prettified - prettifying is
 * the renderer's job, not the destination's.
 *
 * @example
 * ```js
 * import { fsOutputAdapter } from '@graphql-markdown/utils/fs';
 *
 * await fsOutputAdapter.writeFile("./docs/api/query.md", "# Query")
 * ```
 */
export const fsOutputAdapter: OutputAdapter = {
  writeFile: async (filePath: string, content: string): Promise<void> => {
    await saveFile(filePath, content);
  },
  ensureDir: async (
    dirPath: string,
    options?: EnsureDirOptions,
  ): Promise<void> => {
    await ensureDir(dirPath, options);
  },
  readFile: async (filePath: string): Promise<string | undefined> => {
    try {
      return await readFile(filePath, "utf-8");
    } catch (error) {
      // a missing entry is the answer "there is nothing here", not a failure;
      // reading once rather than stat-then-read also closes the window in
      // which the file can vanish between the two calls
      if ((error as { code?: string }).code === "ENOENT") {
        return undefined;
      }
      throw error;
    }
  },
  removeFile: async (filePath: string): Promise<void> => {
    // nothing to remove is the expected end state, not a failure
    await removeFile(filePath);
  },
};

/**
 * Checks whether a relative path escapes upwards out of its base directory:
 * it is exactly `..` or starts with a `..` path segment (`../` on POSIX,
 * `..\` on Windows). A name that merely starts with two dots (e.g. a
 * directory named `..config`) is *not* an escape and stays inside.
 *
 * @param rel - The relative path to check
 * @returns `true` when the path escapes upwards
 */
export const isUpwardRelative = (rel: string): boolean => {
  return rel === ".." || rel.startsWith("../") || rel.startsWith("..\\");
};
