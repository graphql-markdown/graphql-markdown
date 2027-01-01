/**
 * Schema loading helpers for the git history.
 *
 * Schemas are loaded with `loadSchema` + `GraphQLFileLoader`, the same
 * loader pair `@graphql-markdown/diff` uses for its schema reference, so a
 * schema that loads for change detection loads for the history too.
 *
 * @module
 */

import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { loadSchema } from "@graphql-tools/load";
import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import { GraphQLSchema } from "graphql";

import { compareCodeUnits } from "@graphql-markdown/utils";

import { GRAPHQL_FILE_PATTERN } from "./files.ts";

/**
 * Recursively collects the GraphQL files under a directory.
 *
 * @param dir - The directory to walk
 * @returns A promise resolving to the absolute file paths, sorted for
 *   deterministic loading order
 */
const collectGraphQLFiles = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, {
    recursive: true,
    withFileTypes: true,
  });
  return (
    entries
      .filter((entry) => {
        return entry.isFile() && GRAPHQL_FILE_PATTERN.test(entry.name);
      })
      .map((entry) => {
        return join(entry.parentPath, entry.name);
      })
      // code-unit order is deterministic for file paths.
      .sort(compareCodeUnits)
  );
};

/**
 * Creates the empty schema used as the diff baseline when a revision has no
 * schema files (e.g. the schema file was added later, or deleted at that
 * revision). Diffing against it reports every type as added (or removed).
 *
 * A private copy of the one of `@graphql-markdown/changelog`: this package
 * does not depend on it, and it only loads this package on demand.
 *
 * @returns A new empty `GraphQLSchema`
 */
export const emptySchema = (): GraphQLSchema => {
  return new GraphQLSchema({});
};

/**
 * Loads the schema from all GraphQL files under a directory (typically a
 * `git archive` extraction). Multiple files are merged by `loadSchema`, the
 * same way a multi-file schema is loaded from the working tree.
 *
 * @param dir - The directory holding the extracted schema files
 * @returns A promise resolving to the loaded schema, or an empty schema when
 *   the directory contains no GraphQL file
 */
export const loadSchemaFromDir = async (
  dir: string,
): Promise<GraphQLSchema> => {
  const files = await collectGraphQLFiles(dir);
  if (files.length === 0) {
    return emptySchema();
  }
  return loadSchema(files, { loaders: [new GraphQLFileLoader()] });
};
