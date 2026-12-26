/**
 * Guard of the `#import` statements of a historical revision: the loader reads
 * imported files from disk, so every import must lead to a file extracted from
 * that revision.
 *
 * @module
 */

import { posix, win32 } from "node:path";

import { extractImportLines } from "@graphql-tools/import";

/** What an import line starts with, up to what it imports. */
const IMPORT_KEYWORD: RegExp = /^#\s*import\s+/;

/** One imported name, or `*`. */
const IMPORTED_NAME: RegExp = /^[\w.*]+$/;

/** The word between the imported names and the path. */
const FROM_KEYWORD: string = "from";

/**
 * Tells whether what follows `import` leads to the path: nothing, or `*` or a
 * list of names, then `from`, each set apart by spaces.
 *
 * @param clause - The text between `import` and the quoted path
 * @returns `true` for one of these forms
 */
const isImportClause = (clause: string): boolean => {
  if (clause === "") {
    return true;
  }
  const words = clause.trimEnd();
  const names = words.slice(0, -FROM_KEYWORD.length);
  const list = names.trimEnd();
  const isSetApart = words !== clause && list !== names;
  return (
    isSetApart &&
    words.endsWith(FROM_KEYWORD) &&
    list.split(",").every((name) => {
      return IMPORTED_NAME.test(name.trim());
    })
  );
};

/**
 * Finds the quoted text that ends a statement.
 *
 * @param statement - A line without its closing `;`
 * @returns The position of the opening quote, or `-1` when the statement does
 * not end with a quoted text
 */
const findClosingText = (statement: string): number => {
  const quote = statement.at(-1);
  return quote === '"' || quote === "'"
    ? statement.lastIndexOf(quote, statement.length - 2)
    : -1;
};

/**
 * Reads the path of an import line, accepting only forms that cannot be read
 * another way: the quoted path ends the line, up to an optional `;`, and
 * holds no quote. A line with more quotes is refused, as the loader could read
 * another path from it.
 *
 * @param line - A line holding an import
 * @returns The path, or `undefined` when the line is not of an accepted form
 */
const readImportPath = (line: string): string | undefined => {
  const statement = (line.endsWith(";") ? line.slice(0, -1) : line).trimEnd();
  const open = findClosingText(statement);
  const keyword = IMPORT_KEYWORD.exec(statement)?.[0];
  if (keyword === undefined || open < keyword.length) {
    return undefined;
  }
  const path = statement.slice(open + 1, -1);
  const isQuoteFree = !path.includes('"') && !path.includes("'");
  return isQuoteFree && isImportClause(statement.slice(keyword.length, open))
    ? path
    : undefined;
};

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
  const target = readImportPath(line);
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
    // The loader's own reading, which leaves out strings and descriptions.
    const refused = extractImportLines(
      decoder.decode(content),
    ).importLines.some((line) => {
      return !isLocalImport(line, file, files);
    });
    if (refused) {
      // No path here: warnings cut the message at the first one.
      throw new Error(
        'An #import must be a relative path to a schema file the "schema" location selects.',
      );
    }
  }
};
