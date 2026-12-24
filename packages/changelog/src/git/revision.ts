/**
 * Loading of historical revisions by the git source: a revision whose schema
 * is invalid is skipped with a warning, any other failure stops the changelog.
 *
 * @module
 */

import { realpath } from "node:fs/promises";

import { log, LogLevel } from "@graphql-markdown/logger";
import type { GraphQLSchema } from "@graphql-markdown/types";

import { listSchemaBlobsAtRef } from "./adapter.ts";
import { loadSchemaAtRef } from "./extract.ts";
import { describeLoadError, InvalidRevisionError } from "./load-error.ts";
import { walkSchemaCommits, WALK_BOUND } from "./log.ts";
import { SchemaFileLimitError } from "../schema/files.ts";
import type { GitContext } from "../types.ts";

/**
 * Maximum number of commits changing the schema that are loaded to find a
 * valid one to compare with: it bounds the cost of a long invalid history.
 */
const MAX_BASELINE_LOOKBACK: number = 100;

/** Length of the abbreviated commit sha shown in messages. */
const SHORT_SHA_LENGTH: number = 7;

/**
 * Lists the spellings of the folders an error message may hold.
 *
 * @param ctx - The git context
 * @returns A promise resolving to the work folder and repository root, as
 *   given and resolved through symlinks
 */
const hiddenFolders = async (ctx: GitContext): Promise<string[]> => {
  const folders = [ctx.workDir, ctx.repoRoot];
  const resolved = await Promise.all(
    folders.map(async (folder) => {
      return realpath(folder);
    }),
  );
  return [...folders, ...resolved];
};

/**
 * Loads the schema of a revision, reporting an invalid one instead of
 * throwing.
 *
 * @param ctx - The git context
 * @param ref - The revision
 * @returns A promise resolving to the schema, or to the load error of an
 *   invalid revision
 * @throws Any error that is not a property of the schema, so that its result
 *   is never cached
 */
const tryLoadRevision = async (
  ctx: GitContext,
  ref: string,
): Promise<{ error: unknown } | { schema: GraphQLSchema }> => {
  try {
    return { schema: await loadSchemaAtRef(ctx, ref) };
  } catch (error: unknown) {
    if (error instanceof InvalidRevisionError) {
      return { error: error.cause };
    }
    // Raised while listing the files, yet a property of the revision.
    if (error instanceof SchemaFileLimitError) {
      return { error };
    }
    throw error;
  }
};

/**
 * Loads the schema of a historical revision, skipping an invalid one with a
 * warning.
 *
 * @param ctx - The git context
 * @param sha - The commit sha
 * @param announce - Whether to warn when skipped; unset for a revision
 *   another warning already covers
 * @returns A promise resolving to the schema, or `undefined` when skipped
 */
export const loadRevision = async (
  ctx: GitContext,
  sha: string,
  announce: boolean = true,
): Promise<GraphQLSchema | undefined> => {
  const result = await tryLoadRevision(ctx, sha);
  if ("schema" in result) {
    return result.schema;
  }
  if (!announce) {
    return undefined;
  }
  const reason = describeLoadError(result.error, await hiddenFolders(ctx));
  log(
    `The changelog skips the revision ${sha.slice(0, SHORT_SHA_LENGTH)}, whose schema cannot be loaded: ${reason}`,
    LogLevel.warn,
  );
  return undefined;
};

/**
 * Describes the schema files of a revision.
 *
 * @param ctx - The git context
 * @param ref - The revision
 * @returns A promise resolving to the paths and contents of the files, or
 *   `undefined` when there are too many of them
 */
const describeFiles = async (
  ctx: GitContext,
  ref: string,
): Promise<string | undefined> => {
  try {
    const files = await listSchemaBlobsAtRef(ctx.repoRoot, ref, ctx.matcher);
    return JSON.stringify(files);
  } catch (error: unknown) {
    if (error instanceof SchemaFileLimitError) {
      return undefined;
    }
    throw error;
  }
};

/**
 * Tells whether two revisions have the same schema files.
 *
 * @param ctx - The git context
 * @param ref - A revision
 * @param other - Another revision
 * @returns A promise resolving to `true` when their files are the same, or
 *   both too many
 */
const hasSameFiles = async (
  ctx: GitContext,
  ref: string,
  other: string,
): Promise<boolean> => {
  return (await describeFiles(ctx, ref)) === (await describeFiles(ctx, other));
};

/** The result of a lookup of a valid schema. */
export interface SchemaLookup {
  /** The newest valid schema, when one was found. */
  schema?: GraphQLSchema;
  /** Whether every commit back to the start of the history was looked at. */
  reachedStart: boolean;
}

/**
 * Looks for the newest valid schema at or before a commit of the main line,
 * ignoring `since`: such a revision is only compared with, never listed.
 * Revisions are loaded as the walk finds them, at most
 * {@link MAX_BASELINE_LOOKBACK} of them.
 *
 * The caller has already found the schema at the starting commit invalid. The
 * first commit the walk lists is neither loaded nor counted when it has the
 * same schema files: it usually does, being the starting commit or only
 * followed by commits leaving them unchanged.
 *
 * @param ctx - The git context
 * @param fromSha - The commit to look back from; `HEAD` when unset
 * @returns A promise resolving to the {@link SchemaLookup}
 */
export const findValidSchema = async (
  ctx: GitContext,
  fromSha?: string,
): Promise<SchemaLookup> => {
  const revisions = walkSchemaCommits(
    ctx.repoRoot,
    ctx.matcher,
    undefined,
    WALK_BOUND,
    fromSha,
  );
  let loaded = 0;
  let isFirst = true;
  let step = await revisions.next();
  while (step.done !== true) {
    const { sha } = step.value;
    const isStart =
      isFirst && (await hasSameFiles(ctx, fromSha ?? "HEAD", sha));
    isFirst = false;
    if (!isStart) {
      // One commit more than may be loaded: the start was not reached.
      if (loaded >= MAX_BASELINE_LOOKBACK) {
        return { reachedStart: false };
      }
      loaded += 1;
      const result = await tryLoadRevision(ctx, sha);
      if ("schema" in result) {
        return { schema: result.schema, reachedStart: false };
      }
    }
    step = await revisions.next();
  }
  return { reachedStart: !step.value.bounded };
};

/**
 * Loads the schema the uncommitted changes are compared with: the one of
 * `HEAD`, or of the last valid revision when `HEAD` is invalid.
 *
 * @param ctx - The git context
 * @returns A promise resolving to the schema, or `undefined` when no revision
 *   looked at can be loaded
 */
export const loadLastValidSchema = async (
  ctx: GitContext,
): Promise<GraphQLSchema | undefined> => {
  const head = await tryLoadRevision(ctx, "HEAD");
  if ("schema" in head) {
    return head.schema;
  }
  const reason = describeLoadError(head.error, await hiddenFolders(ctx));
  const { schema } = await findValidSchema(ctx);
  log(
    schema === undefined
      ? `The schema committed at HEAD cannot be loaded, and no valid schema was found in the commits before it, so uncommitted changes are not listed: ${reason}`
      : `The schema committed at HEAD cannot be loaded, so uncommitted changes are compared with the last valid revision: ${reason}`,
    LogLevel.warn,
  );
  return schema;
};
