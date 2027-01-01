/**
 * Schema loading helpers for the changelog package.
 *
 * Schemas are loaded with `loadSchema` + `GraphQLFileLoader`, the same
 * loader pair `@graphql-markdown/diff` uses for its schema reference, so a
 * schema that loads for change detection loads for the changelog too.
 *
 * @module
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadSchema } from "@graphql-tools/load";
import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import { GraphQLSchema } from "graphql";

import { SCHEMA_REF } from "@graphql-markdown/diff";

/**
 * Creates the empty schema used as the diff baseline when there is no former
 * schema. Diffing against it reports every type as added.
 *
 * `@graphql-markdown/diff-git` has a private copy: it does not depend on this
 * package, which only loads it on demand.
 *
 * @returns A new empty `GraphQLSchema`
 */
export const emptySchema = (): GraphQLSchema => {
  return new GraphQLSchema({});
};

/**
 * Loads a schema from its SDL string, via a temporary file (loaders take
 * file pointers, not raw SDL). Used to reload the SDL stored in a snapshot
 * entry.
 *
 * The SDL is our own print of a valid schema, so it is not validated again: a
 * code-first or transformed schema may apply directives it does not define.
 *
 * @param sdl - The schema SDL (e.g. produced by `printSchemaReference`)
 * @returns A promise resolving to the loaded schema
 * @throws Error when the SDL cannot be loaded (syntax error, unknown type)
 */
export const loadSchemaFromSdl = async (
  sdl: string,
): Promise<GraphQLSchema> => {
  // A schema without types prints as an empty string, which loaders reject.
  if (sdl.trim() === "") {
    return emptySchema();
  }
  const tmp = await mkdtemp(join(tmpdir(), "graphql-markdown-changelog-"));
  try {
    const file = join(tmp, SCHEMA_REF);
    await writeFile(file, sdl);
    return await loadSchema(file, {
      loaders: [new GraphQLFileLoader()],
      assumeValidSDL: true,
    });
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
};
