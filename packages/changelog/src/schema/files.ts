/**
 * Shared limits and file matching for the schema files the "git" source
 * extracts from the repository history.
 *
 * @module
 */

/**
 * File names the changelog loads as GraphQL SDL (the other schema formats
 * cannot be diffed from the history): the extensions of
 * `@graphql-tools/graphql-file-loader`, case-sensitive like the loader.
 */
export const GRAPHQL_FILE_PATTERN: RegExp = /\.(gql|gqls|graphql|graphqls)$/;

/**
 * Names that are clearly those of a file without a schema: a symbolic link so
 * named is not taken for a folder.
 */
export const NON_SCHEMA_FILE_NAME: RegExp =
  /^(?:license|readme)$|\.(?:cjs|css|cts|gif|html|jpeg|jpg|js|json|md|mdx|mjs|mts|png|svg|toml|ts|txt|yaml|yml)$/i;

/** Maximum number of schema files extracted for a single revision. */
export const MAX_SCHEMA_FILES: number = 1000;

/** A revision holds more schema files than the git source extracts. */
export class SchemaFileLimitError extends Error {
  override readonly name: string = "SchemaFileLimitError";

  constructor() {
    super(
      `The schema paths match more than ${MAX_SCHEMA_FILES} GraphQL files at one revision: narrow "schema" to the schema directory.`,
    );
  }
}

/** Maximum size, in bytes, of a single extracted schema file (10 MiB). */
export const MAX_SCHEMA_FILE_BYTES: number = 10_485_760;

/** Maximum directory depth walked when listing the schema files of a revision. */
export const MAX_TREE_DEPTH: number = 64;
