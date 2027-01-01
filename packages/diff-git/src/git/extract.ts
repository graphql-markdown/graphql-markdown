/**
 * Schema extraction of the git source: loads the schema at a git revision by
 * walking the tree and reading each schema blob into a scratch directory,
 * and checks that HEAD holds SDL schema files at all.
 *
 * @module
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, posix, relative, sep } from "node:path";

import { log, LogLevel } from "@graphql-markdown/logger";
import type { GraphQLSchema } from "@graphql-markdown/types";
import { isUpwardRelative } from "@graphql-markdown/utils";

import {
  listSchemaBlobsAtRef,
  readBlobContent,
  type SchemaBlob,
} from "./adapter.ts";
import { assertLocalImports } from "./imports.ts";
import { InvalidRevisionError, isInvalidSchemaError } from "./load-error.ts";
import {
  GRAPHQL_FILE_PATTERN,
  MAX_SCHEMA_FILE_BYTES,
} from "../schema/files.ts";
import { loadSchemaFromDir } from "../schema/loader.ts";
import {
  formatSchemaPath,
  hasPatternCharacters,
  type SchemaMatcher,
  type SchemaPath,
} from "../schema/matcher.ts";
import type { GitContext } from "../types.ts";

/** Length of the abbreviated revision shown in log messages. */
const SHORT_REF_LENGTH: number = 7;

/** Why each entry is not followed: the path is appended to the message. */
const UNFOLLOWED_MESSAGES: Record<
  Exclude<SchemaBlob["kind"], "file">,
  string
> = {
  link: 'The schema can go through a symbolic link, which the "git" changelog source does not follow:',
  submodule:
    'The schema can go through a submodule, which the "git" changelog source does not read:',
};

/** What reading the schema files of a revision needs. */
type ExtractContext = Pick<
  GitContext,
  "cache" | "cwd" | "matcher" | "repoRoot" | "workDir"
>;

/** Where the schema locations are read from. */
type Folders = Pick<GitContext, "cwd" | "repoRoot">;

/**
 * Tells how to get past a link or a submodule.
 *
 * @param path - Its repository-relative path
 * @param folders - The repository root and the folder locations start from
 * @returns The advice
 */
const adviseOn = (path: string, { cwd, repoRoot }: Folders): string => {
  const segments = relative(cwd, join(repoRoot, path)).split(sep);
  // Excluding the folder the locations start from would leave nothing.
  const holdsCwd = segments.every((segment) => {
    return segment === "" || segment === "..";
  });
  const location = segments.join("/");
  // An exclusion holding such characters would not match the path itself.
  if (holdsCwd || hasPatternCharacters(location)) {
    return 'Select the real files in "schema" instead.';
  }
  // A name with a schema extension may be a file, which "/**" does not match.
  const exclusion = GRAPHQL_FILE_PATTERN.test(location)
    ? location
    : `${location}/**`;
  return `Select the real files in "schema" instead, or leave it out by adding "!${exclusion}" to it.`;
};

/**
 * Gets the error of the first link or submodule the schema can go through: it
 * is not followed, so the schema would be incomplete.
 *
 * @param blobs - The schema entries of a revision
 * @param folders - The repository root and the folder locations start from
 * @returns The error, when there is one
 */
const findUnfollowedError = (
  blobs: SchemaBlob[],
  folders: Folders,
): Error | undefined => {
  for (const { kind, path } of blobs) {
    if (kind !== "file") {
      // Warnings cut the message at the first path.
      return new Error(
        `${UNFOLLOWED_MESSAGES[kind]} ${path}. ${adviseOn(path, folders)}`,
      );
    }
  }
  return undefined;
};

/**
 * Fails when HEAD holds no GraphQL SDL file under the schema paths: the "git"
 * source can only diff `.gql`, `.gqls`, `.graphql` and `.graphqls` files, so other
 * schema formats (introspection JSON, code-first modules) would otherwise
 * produce an empty history and an "Unreleased" entry listing every type.
 *
 * @param folders - The repository root and the folder locations start from
 * @param schemaPaths - The schema paths, as shown in the error
 * @param matcher - The compiled schema paths
 * @param cache - isomorphic-git's object cache
 */
export const assertSchemaFilesAtHead = async (
  { cwd, repoRoot }: Folders,
  schemaPaths: SchemaPath[],
  matcher: SchemaMatcher,
  cache: object,
): Promise<void> => {
  const blobs = await listSchemaBlobsAtRef(repoRoot, "HEAD", matcher, cache);
  if (blobs.length === 0) {
    const shown = schemaPaths
      .map((path) => {
        return JSON.stringify(formatSchemaPath(path) || ".");
      })
      .join(", ");
    throw new Error(
      `The "git" changelog source found no .gql, .gqls, .graphql or .graphqls file committed under ${shown}. Other schema formats are not supported: use "source: snapshot" instead.`,
    );
  }
  const unfollowed = findUnfollowedError(blobs, { cwd, repoRoot });
  if (unfollowed !== undefined) {
    throw unfollowed;
  }
};

/**
 * Builds the schema of the extracted files of a revision.
 *
 * @param dir - The folder holding the files
 * @returns A promise resolving to the schema
 * @throws InvalidRevisionError when the files do not make a schema
 */
const buildRevisionSchema = async (dir: string): Promise<GraphQLSchema> => {
  try {
    return await loadSchemaFromDir(dir);
  } catch (error: unknown) {
    if (isInvalidSchemaError(error)) {
      throw new InvalidRevisionError(error);
    }
    throw error;
  }
};

/**
 * Reads the schema files of a revision, leaving out the ones too large to load
 * and the ones that would be written outside the extraction folder.
 *
 * @param ctx - The git context
 * @param ref - The revision
 * @param blobs - The schema files of the revision
 * @returns A promise resolving to the content of each file, by repository path
 */
const readSchemaFiles = async (
  ctx: ExtractContext,
  ref: string,
  blobs: SchemaBlob[],
): Promise<Map<string, Uint8Array>> => {
  const files = new Map<string, Uint8Array>();
  for (const { path, oid } of blobs) {
    // Defense in depth: git tree entries are repository-relative, but a
    // crafted tree object can hold `..` segments; never write outside the
    // scratch directory.
    if (isUpwardRelative(posix.normalize(path)) || isAbsolute(path)) {
      continue;
    }
    const content = await readBlobContent(ctx.repoRoot, oid, ctx.cache);
    if (content.byteLength > MAX_SCHEMA_FILE_BYTES) {
      log(
        `The schema file "${path}" is larger than ${MAX_SCHEMA_FILE_BYTES} bytes at revision ${ref.slice(0, SHORT_REF_LENGTH)} and is skipped by the changelog.`,
        LogLevel.warn,
      );
      continue;
    }
    files.set(path, content);
  }
  return files;
};

/**
 * Refuses the imports of a revision that lead anywhere else than its files.
 *
 * @param files - The files of the revision
 * @throws InvalidRevisionError on such an import
 */
const checkImports = (files: ReadonlyMap<string, Uint8Array>): void => {
  try {
    assertLocalImports(files);
  } catch (error: unknown) {
    throw new InvalidRevisionError(error);
  }
};

/**
 * Loads the schema at a git revision: the schema files are enumerated by
 * walking the tree at the revision and each blob is read into a per-revision
 * scratch directory, then loaded with `GraphQLFileLoader`.
 *
 * Tree walking + blob reading is used instead of `git archive` because
 * `git archive` respects `.gitattributes` `export-ignore`: a schema file
 * marked export-ignore is silently excluded from the archive at every
 * revision, making it look absent from the whole history (the changelog
 * would list the entire schema as additions at every entry). A pathspec
 * matching no file at the revision simply lists nothing, so a revision with
 * no schema file at all loads as an empty schema, and the diff reports the
 * additions (or removals).
 *
 * @param ctx - The git context
 * @param ref - The revision to load (commit sha, tag, or `HEAD`)
 * @returns A promise resolving to the schema at that revision
 * @throws InvalidRevisionError when its files do not make a schema
 */
export const loadSchemaAtRef = async (
  ctx: ExtractContext,
  ref: string,
): Promise<GraphQLSchema> => {
  const extractDir = join(ctx.workDir, ref.replaceAll(/[^a-zA-Z0-9._-]/g, "_"));
  await mkdir(extractDir, { recursive: true });
  try {
    const blobs = await listSchemaBlobsAtRef(
      ctx.repoRoot,
      ref,
      ctx.matcher,
      ctx.cache,
    );
    const unfollowed = findUnfollowedError(blobs, ctx);
    if (unfollowed !== undefined) {
      throw new InvalidRevisionError(unfollowed);
    }
    const files = await readSchemaFiles(ctx, ref, blobs);
    checkImports(files);
    for (const [path, content] of files) {
      const destination = join(extractDir, path);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, content);
    }
    return await buildRevisionSchema(extractDir);
  } finally {
    await rm(extractDir, { recursive: true, force: true });
  }
};
