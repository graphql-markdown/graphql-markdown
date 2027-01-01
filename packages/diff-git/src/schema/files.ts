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
 * File names of the other formats a schema can be loaded from (introspection
 * JSON, code modules, components and YAML): their content at a revision cannot
 * be compared.
 */
export const NON_SDL_SOURCE_PATTERN: RegExp =
  /\.(json5?|ya?ml|[cm]?[jt]s|[jt]sx|vue|svelte|astro)$/i;

/** Names, in lower case, of files without extension that hold no schema. */
const NON_SCHEMA_NAMES: ReadonlySet<string> = new Set(["license", "readme"]);

/** Extensions, in lower case, of files that hold no schema. */
const NON_SCHEMA_EXTENSIONS: ReadonlySet<string> = new Set([
  ".cjs",
  ".css",
  ".cts",
  ".gif",
  ".html",
  ".jpeg",
  ".jpg",
  ".js",
  ".json",
  ".md",
  ".mdx",
  ".mjs",
  ".mts",
  ".png",
  ".svg",
  ".toml",
  ".ts",
  ".txt",
  ".yaml",
  ".yml",
]);

/**
 * Tells whether a name is clearly that of a file without a schema: a symbolic
 * link so named is not taken for a folder.
 *
 * @param fileName - The name, without folder, in any case
 * @returns `true` for a known file name or extension
 */
export const isNonSchemaFileName = (fileName: string): boolean => {
  const name = fileName.toLowerCase();
  // Unlike `extname`, this also reads a bare ".md" as an extension. Without
  // any dot, the last character is taken, which is no extension.
  const extension = name.slice(name.lastIndexOf("."));
  return NON_SCHEMA_NAMES.has(name) || NON_SCHEMA_EXTENSIONS.has(extension);
};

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
