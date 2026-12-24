/**
 * Guard of the `#import` statements of a historical revision: the loader reads
 * imported files from disk, so every import must lead to a file extracted from
 * that revision.
 *
 * @module
 */

import { posix, win32 } from "node:path";

/** A line the loader may read as an import: it needs a quoted path. */
const IMPORT_CANDIDATE: RegExp = /^#\s*import\s[^"']*["']/;

/**
 * The only import forms accepted, with the path as second group: `*` or a list
 * of names followed by `from`, or the path alone. A line holding more quotes is
 * refused, as the loader could read another path from it.
 */
const IMPORT_LINE: RegExp =
  /^#\s*import\s+(?:(?:\*|[\w.*]+(?:\s*,\s*[\w.*]+)*)\s+from\s+)?(["'])([^"']*)\1\s*;?$/;

/** Prefix of an import resolved like a module, which can name any file. */
const MODULE_IMPORT_PREFIX: string = "require:";

/**
 * Tells whether an import leads to one of the files of the revision.
 *
 * @param line - A line holding an import
 * @param file - The repository path of the importing file
 * @param files - The files of the revision
 * @returns `true` when the loader can only read one of these files
 */
const isLocalImport = (
  line: string,
  file: string,
  files: ReadonlyMap<string, unknown>,
): boolean => {
  const target = IMPORT_LINE.exec(line)?.[2];
  return (
    target !== undefined &&
    !posix.isAbsolute(target) &&
    !win32.isAbsolute(target) &&
    !target.startsWith(MODULE_IMPORT_PREFIX) &&
    files.has(posix.join(posix.dirname(file), target))
  );
};

/**
 * Fails when a file of the revision imports anything else than another file of
 * the revision: an absolute path, a path leaving the extraction folder, a
 * module name or a missing file would be read from today's disk.
 *
 * @param files - The content of each schema file, by repository path
 * @throws Error on such an import
 */
export const assertLocalImports = (
  files: ReadonlyMap<string, Uint8Array>,
): void => {
  const decoder = new TextDecoder();
  for (const [file, content] of files) {
    const refused = decoder
      .decode(content)
      .split("\n")
      .some((text) => {
        const line = text.trim();
        return IMPORT_CANDIDATE.test(line) && !isLocalImport(line, file, files);
      });
    if (refused) {
      // No path here: warnings cut the message at the first one.
      throw new Error(
        'An #import must be a relative path to a schema file the "schema" location selects.',
      );
    }
  }
};
