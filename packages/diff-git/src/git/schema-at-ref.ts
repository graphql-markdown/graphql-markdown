/**
 * Loading of the schema committed at a ref, for the diff module: a failure is
 * returned as a reason to show to the user instead of being thrown.
 *
 * @module
 */

import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { GraphQLSchema } from "@graphql-markdown/types";

import {
  findRepoRoot,
  listSchemaBlobsAtRef,
  readBlobContent,
  resolveCommitRef,
  type NonSdlFile,
  type SchemaBlob,
} from "./adapter.ts";
import { loadSchemaAtRef } from "./extract.ts";
import { describeLoadError, InvalidRevisionError } from "./load-error.ts";
import { MAX_SCHEMA_FILE_BYTES } from "../schema/files.ts";
import { listPointers } from "../schema/location.ts";
import { createSchemaMatcher, type SchemaMatcher } from "../schema/matcher.ts";
import { resolveRepoPaths } from "../schema/repo-paths.ts";
import type { GitContext } from "../types.ts";

/** Prefix of the scratch folder the schema files of the ref are written to. */
const REF_DIR_PREFIX: string = "graphql-markdown-ref-";

/** Reason shown outside a git repository. */
const NO_REPOSITORY_REASON: string =
  "the working directory is not inside a git repository";

/** Reason shown for a ref that does not resolve to a commit. */
const UNKNOWN_REF_REASON: string =
  "it is not a branch, tag or commit of this repository (in CI, fetch it first)";

/** Reason shown for a schema location leaving the repository. */
const OUTSIDE_REPOSITORY_REASON: string =
  "a schema path is outside the git repository";

/** Reason shown when the ref holds no schema file. */
const NO_SCHEMA_FILE_REASON: string =
  "there is no GraphQL SDL file under the schema paths at this ref";

/** Reason shown for a schema going through an entry that is not followed. */
const UNFOLLOWED_REASON: string =
  "the schema can go through a symbolic link or a submodule, which is not followed";

/** The schema committed at a ref, or why it cannot be read. */
export type RefSchema = { reason: string } | { schema: GraphQLSchema };

/** The repository and schema files a ref is read from. */
type RefContext = Pick<GitContext, "cache" | "cwd" | "matcher" | "repoRoot">;

/**
 * Loads the schema of a commit through a scratch folder, removed afterwards.
 *
 * @param ctx - The repository and schema files
 * @param sha - The commit sha
 * @returns A promise resolving to the schema, or to why it is invalid
 */
const extractSchema = async (
  ctx: RefContext,
  sha: string,
): Promise<RefSchema> => {
  const workDir = await mkdtemp(join(tmpdir(), REF_DIR_PREFIX));
  try {
    return { schema: await loadSchemaAtRef({ ...ctx, workDir }, sha) };
  } catch (error: unknown) {
    // Absolute paths must not be disclosed in logs.
    const folders = [workDir, await realpath(workDir), ctx.repoRoot];
    const invalid = error instanceof InvalidRevisionError;
    const detail = describeLoadError(invalid ? error.cause : error, folders);
    const what = invalid
      ? "the schema at this ref is invalid"
      : "the schema files cannot be read";
    return { reason: `${what} (${detail})` };
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
};

/**
 * Finds a schema file too large to be loaded.
 *
 * @param ctx - The repository and schema files
 * @param blobs - The schema files of the commit
 * @returns A promise resolving to its repository-relative path, if any
 */
const findOversizedFile = async (
  ctx: RefContext,
  blobs: SchemaBlob[],
): Promise<string | undefined> => {
  for (const { path, oid } of blobs) {
    const content = await readBlobContent(ctx.repoRoot, oid, ctx.cache);
    if (content.byteLength > MAX_SCHEMA_FILE_BYTES) {
      return path;
    }
  }
  return undefined;
};

/**
 * Finds a file that is not SDL and no longer has the content it has at the ref.
 * Its schema cannot be compared: once it is edited or deleted, what it added at
 * the ref is gone from the current schema, and nothing else shows it.
 *
 * @param ctx - The repository and schema files
 * @param files - The non-SDL files of the commit
 * @returns A promise resolving to the repository-relative path of the first
 *   edited or deleted one, if any
 */
const findChangedFile = async (
  ctx: RefContext,
  files: NonSdlFile[],
): Promise<string | undefined> => {
  for (const { path, oid } of files) {
    const committed = await readBlobContent(ctx.repoRoot, oid, ctx.cache);
    try {
      const current = await readFile(join(ctx.repoRoot, path));
      if (!current.equals(committed)) {
        return path;
      }
    } catch {
      return path;
    }
  }
  return undefined;
};

/**
 * Reads the schema files of a commit, once the repository and the ref are known.
 *
 * @param ctx - The repository and schema files
 * @param sha - The commit sha
 * @returns A promise resolving to the schema, or to why it cannot be read
 */
const readCommitSchema = async (
  ctx: RefContext,
  sha: string,
): Promise<RefSchema> => {
  try {
    const nonSdlFiles: NonSdlFile[] = [];
    const blobs = await listSchemaBlobsAtRef(
      ctx.repoRoot,
      sha,
      ctx.matcher,
      ctx.cache,
      (file) => {
        nonSdlFiles.push(file);
      },
    );
    const changed = await findChangedFile(ctx, nonSdlFiles);
    if (changed !== undefined) {
      return {
        reason: `the schema file "${changed}" is not a GraphQL SDL file and changed since this ref`,
      };
    }
    if (blobs.length === 0) {
      return { reason: NO_SCHEMA_FILE_REASON };
    }
    const unfollowed = blobs.some((blob) => {
      return blob.kind !== "file";
    });
    if (unfollowed) {
      return { reason: UNFOLLOWED_REASON };
    }
    // The schema would be incomplete without it.
    const oversized = await findOversizedFile(ctx, blobs);
    if (oversized !== undefined) {
      return {
        reason: `the schema file "${oversized}" is larger than ${MAX_SCHEMA_FILE_BYTES} bytes`,
      };
    }
    return await extractSchema(ctx, sha);
  } catch (error: unknown) {
    const detail = describeLoadError(error, [ctx.repoRoot]);
    return { reason: `the schema files cannot be read (${detail})` };
  }
};

/**
 * Loads the schema committed at a ref, from the schema files of the configured
 * location. Relative locations start from the process working directory, as
 * for the schema core loads.
 *
 * @param ref - The branch, tag or commit sha
 * @param schemaLocation - The configured schema location
 * @returns A promise resolving to the schema, or to why it cannot be read
 */
export const loadSchemaFromRef = async (
  ref: string,
  schemaLocation: unknown,
): Promise<RefSchema> => {
  const cwd = process.cwd();
  // One per run, never kept: the repository may change before the next one.
  const cache = {};
  let repoRoot: string;
  try {
    repoRoot = await findRepoRoot(cwd);
  } catch {
    return { reason: NO_REPOSITORY_REASON };
  }
  let sha: string;
  try {
    sha = await resolveCommitRef(repoRoot, ref, cache);
  } catch {
    return { reason: UNKNOWN_REF_REASON };
  }
  const pointers = listPointers(schemaLocation);
  if (pointers.length === 0) {
    return { reason: NO_SCHEMA_FILE_REASON };
  }
  let matcher: SchemaMatcher;
  try {
    matcher = createSchemaMatcher(resolveRepoPaths(repoRoot, cwd, pointers));
  } catch {
    return { reason: OUTSIDE_REPOSITORY_REASON };
  }
  return readCommitSchema({ cache, cwd, matcher, repoRoot }, sha);
};
