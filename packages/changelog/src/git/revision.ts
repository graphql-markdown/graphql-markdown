/**
 * Loading of historical revisions by the git source: a revision whose schema
 * is invalid is skipped with a warning, any other failure stops the changelog.
 *
 * @module
 */

import { realpath } from "node:fs/promises";

import { log, LogLevel } from "@graphql-markdown/logger";
import type { GraphQLSchema } from "@graphql-markdown/types";

import { loadSchemaAtRef } from "./extract.ts";
import type { GitContext } from "../types.ts";

/** Length of the abbreviated commit sha shown in messages. */
const SHORT_SHA_LENGTH: number = 7;

/** Maximum length of the failure reason shown in a warning. */
const MAX_REASON_LENGTH: number = 200;

/** Code of the error raised for an `#import` of a missing file. */
const MISSING_IMPORT_CODE: string = "MODULE_NOT_FOUND";

/**
 * Names of the errors raised for an invalid schema: parse errors, the plain
 * errors of the SDL validation and type merging, and a schema with no type.
 */
const INVALID_SCHEMA_ERRORS: ReadonlySet<string> = new Set([
  "Error",
  "GraphQLError",
  "NoTypeDefinitionsFound",
]);

/**
 * Tells whether a load error is a property of the schema itself (parse,
 * validation or missing import), including every error it wraps. Anything
 * else, such as a system error, a git error or a crash, is not.
 *
 * @param error - The load error
 * @returns `true` when the revision is invalid
 */
export const isInvalidSchemaError = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }
  const { code } = error as { code?: unknown };
  if (code === MISSING_IMPORT_CODE) {
    return true;
  }
  // A system or git error carries a code.
  if (typeof code === "string") {
    return false;
  }
  if (error instanceof AggregateError) {
    return error.errors.every(isInvalidSchemaError);
  }
  return (
    INVALID_SCHEMA_ERRORS.has(error.name) &&
    (error.cause === undefined || isInvalidSchemaError(error.cause))
  );
};

/**
 * Gets the message of the innermost error: the wrapping errors only repeat
 * the file list.
 *
 * @param error - The load error
 * @returns The first non-empty line of the innermost message
 */
const innerMessageLine = (error: unknown): string => {
  if (error instanceof AggregateError && error.errors.length > 0) {
    return innerMessageLine(error.errors[0]);
  }
  const message = error instanceof Error ? error.message : String(error);
  const line = message.split("\n").find((candidate) => {
    return candidate.trim() !== "";
  });
  return line?.trim() ?? "";
};

/**
 * Turns a load error into a one-line reason without filesystem paths or URLs:
 * the known folders are removed first, as their names may hold spaces, then
 * the line is cut at the first word holding a path separator.
 *
 * @param error - The load error
 * @param folders - The folders whose path must not be shown
 * @returns The reason
 */
export const describeLoadError = (
  error: unknown,
  folders: readonly string[],
): string => {
  // Longest first, so a folder holding another one is replaced whole.
  const known = [...folders].sort((a, b) => {
    return b.length - a.length;
  });
  let line = innerMessageLine(error);
  for (const folder of known) {
    line = line.replaceAll(folder, "");
  }
  const words = line.split(" ");
  const firstPath = words.findIndex((word) => {
    return word.includes("/") || word.includes("\\");
  });
  const shown =
    firstPath === -1 ? words : [...words.slice(0, firstPath), "<path>"];
  return shown.join(" ").slice(0, MAX_REASON_LENGTH);
};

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
    if (!isInvalidSchemaError(error)) {
      throw error;
    }
    return { error };
  }
};

/**
 * Loads the schema of a historical revision, skipping an invalid one with a
 * warning.
 *
 * @param ctx - The git context
 * @param sha - The commit sha
 * @returns A promise resolving to the schema, or `undefined` when skipped
 */
export const loadRevision = async (
  ctx: GitContext,
  sha: string,
): Promise<GraphQLSchema | undefined> => {
  const result = await tryLoadRevision(ctx, sha);
  if ("schema" in result) {
    return result.schema;
  }
  const reason = describeLoadError(result.error, await hiddenFolders(ctx));
  log(
    `The changelog skips the revision ${sha.slice(0, SHORT_SHA_LENGTH)}, whose schema cannot be loaded: ${reason}`,
    LogLevel.warn,
  );
  return undefined;
};

/**
 * Loads the schema the uncommitted changes are compared with: the one of
 * `HEAD`, or of the last valid revision when `HEAD` is invalid.
 *
 * @param ctx - The git context
 * @param listRevisions - Lists the revisions of the history, newest first;
 *   only called when `HEAD` is invalid
 * @returns A promise resolving to the schema, or `undefined` when no revision
 *   can be loaded
 */
export const loadLastValidSchema = async (
  ctx: GitContext,
  listRevisions: () => Promise<string[]>,
): Promise<GraphQLSchema | undefined> => {
  const head = await tryLoadRevision(ctx, "HEAD");
  if ("schema" in head) {
    return head.schema;
  }
  const reason = describeLoadError(head.error, await hiddenFolders(ctx));
  log(
    `The schema committed at HEAD cannot be loaded, so uncommitted changes are compared with the last valid revision: ${reason}`,
    LogLevel.warn,
  );
  for (const sha of await listRevisions()) {
    const result = await tryLoadRevision(ctx, sha);
    if ("schema" in result) {
      return result.schema;
    }
  }
  return undefined;
};
