/**
 * Schema extraction of the git source: loads the schema at a git revision by
 * walking the tree and reading each schema blob into a scratch directory,
 * and checks that HEAD holds SDL schema files at all.
 *
 * @module
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative } from "node:path";

import { log, LogLevel } from "@graphql-markdown/logger";
import type { GraphQLSchema } from "@graphql-markdown/types";

import { listSchemaBlobsAtRef, readBlobContent } from "./adapter.ts";
import { InvalidRevisionError, isInvalidSchemaError } from "./load-error.ts";
import { MAX_SCHEMA_FILE_BYTES } from "../schema/files.ts";
import { loadSchemaFromDir } from "../schema/loader.ts";
import { isUpwardRelative } from "../paths.ts";
import type { GitContext } from "../types.ts";

/** Length of the abbreviated revision shown in log messages. */
const SHORT_REF_LENGTH: number = 7;

/**
 * Fails when HEAD holds no GraphQL SDL file under the schema paths: the "git"
 * source can only diff `.graphql`, `.gql` and `.graphqls` files, so other
 * schema formats (introspection JSON, code-first modules) would otherwise
 * produce an empty history and an "Unreleased" entry listing every type.
 */
export const assertSchemaFilesAtHead = async (
  repoRoot: string,
  schemaPaths: string[],
): Promise<void> => {
  const blobs = await listSchemaBlobsAtRef(repoRoot, "HEAD", schemaPaths);
  if (blobs.length === 0) {
    const shown = schemaPaths
      .map((path) => {
        return JSON.stringify(path === "" ? "." : path);
      })
      .join(", ");
    throw new Error(
      `The "git" changelog source found no .graphql, .gql or .graphqls file committed under ${shown}. Other schema formats are not supported: use "source: snapshot" instead.`,
    );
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
  ctx: GitContext,
  ref: string,
): Promise<GraphQLSchema> => {
  const extractDir = join(ctx.workDir, ref.replaceAll(/[^a-zA-Z0-9._-]/g, "_"));
  await mkdir(extractDir, { recursive: true });
  try {
    const blobs = await listSchemaBlobsAtRef(
      ctx.repoRoot,
      ref,
      ctx.schemaPaths,
    );
    for (const { path, oid } of blobs) {
      const content = await readBlobContent(ctx.repoRoot, oid);
      if (content.byteLength > MAX_SCHEMA_FILE_BYTES) {
        log(
          `The schema file "${path}" is larger than ${MAX_SCHEMA_FILE_BYTES} bytes at revision ${ref.slice(0, SHORT_REF_LENGTH)} and is skipped by the changelog.`,
          LogLevel.warn,
        );
        continue;
      }
      const destination = join(extractDir, path);
      // Defense in depth: git tree entries are repository-relative, but a
      // crafted tree object can hold `..` segments; never write outside the
      // scratch directory.
      const relativeToExtract = relative(extractDir, destination);
      if (
        isUpwardRelative(relativeToExtract) ||
        isAbsolute(relativeToExtract)
      ) {
        continue;
      }
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, content);
    }
    return await buildRevisionSchema(extractDir);
  } finally {
    await rm(extractDir, { recursive: true, force: true });
  }
};
