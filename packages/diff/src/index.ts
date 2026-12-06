/**
 * Schema comparison module for GraphQL Markdown.
 * Provides utilities to compare GraphQL schemas and detect changes.
 * @module \@graphql-markdown/diff
 */

import {
  chmod,
  lstat,
  mkdir,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import type { Stats } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";

import { loadSchema } from "@graphql-tools/load";
import { diff, type Change } from "@graphql-inspector/core";
import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";

import type {
  DiffMethodName,
  DiffOptions,
  FunctionCheckSchemaChanges,
  FunctionUpdateSchemaReference,
  GraphQLSchema,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";
import { printSchema } from "@graphql-markdown/graphql";

import { fileExists, readFile } from "@graphql-markdown/utils";

/** File name for storing schema hash */
export const SCHEMA_HASH_FILE = ".schema" as const;
/** File name for storing schema reference */
export const SCHEMA_REF = "schema.graphql" as const;

/**
 * Comparison methods used to determine if a schema has changed.
 */
export enum CompareMethod {
  /** Compare schemas by diffing the content */
  DIFF = "SCHEMA-DIFF",
  /** Compare schemas by comparing hash values */
  HASH = "SCHEMA-HASH",
  /** Force regeneration regardless of changes */
  FORCE = "FORCE",
  /** Skip comparison and assume no changes */
  NONE = "NONE",
}

/**
 * Generates a SHA-256 hash for a GraphQL schema.
 *
 * @param schema - The GraphQL schema to generate a hash for
 * @returns A SHA-256 hash string representing the schema
 */
export const getSchemaHash = (schema: GraphQLSchema): string => {
  const printedSchema = printSchema(schema);
  return createHash("sha256").update(printedSchema).digest("hex");
};

/**
 * Compares a new schema against an existing schema file and returns the differences.
 *
 * @param schemaNew - The new GraphQL schema to compare
 * @param schemaOldLocation - File path to the old schema
 * @returns A promise resolving to an array of schema changes
 */
export const getDiff = async (
  schemaNew: GraphQLSchema,
  schemaOldLocation: string,
): Promise<Change[]> => {
  const schemaOld = await loadSchema(schemaOldLocation, {
    loaders: [new GraphQLFileLoader()],
  });
  return diff(schemaOld, schemaNew);
};

/**
 * Explains why a folder cannot hold the schema reference safely.
 *
 * @param stats - The `lstat` result of the folder
 * @returns The reason, or `undefined` when the folder is safe
 */
const LOOSE_PERMISSIONS = "it is writable by other users";

const getUnsafeReason = (stats: Stats): string | undefined => {
  if (stats.isSymbolicLink()) {
    return "it is a symbolic link";
  }
  if (!stats.isDirectory()) {
    return "it is not a directory";
  }
  const uid = process.getuid?.();
  if (uid === undefined) {
    return undefined;
  }
  if (stats.uid !== uid) {
    return "it is owned by another user";
  }
  if ((stats.mode & 0o022) !== 0) {
    return LOOSE_PERMISSIONS;
  }
  return undefined;
};

/**
 * Inspects a folder. One we own that is writable by others (it existed before us,
 * as our own folders are created 0o700) is tightened to 0o700 and inspected again.
 * A failing `chmod` rejects, which the caller turns into a refusal.
 *
 * @param dir - The folder to inspect
 * @returns The reason the folder is unsafe, or `undefined`
 */
const inspectDir = async (dir: string): Promise<string | undefined> => {
  const reason = getUnsafeReason(await lstat(dir));
  if (reason !== LOOSE_PERMISSIONS) {
    return reason;
  }
  await chmod(dir, 0o700);
  return getUnsafeReason(await lstat(dir));
};

/** Default folder layout: `<root>/graphql-markdown[-uid]/diff/<id>`, all three levels are checked. */
const CHECKED_LEVELS = 3;

/**
 * Checks the folder and its parents up to the per-user root, because another user
 * could pre-create a parent and later swap the folders below it.
 *
 * @param dir - The folder holding the schema reference
 * @returns The first reason found, or `undefined` when every folder is safe
 */
const getUnsafeDirReason = async (dir: string): Promise<string | undefined> => {
  let current = dir;
  for (let level = 0; level < CHECKED_LEVELS; level++) {
    const reason = await inspectDir(current);
    if (reason !== undefined) {
      return `"${current}": ${reason}`;
    }
    current = dirname(current);
  }
  return undefined;
};

/**
 * Creates the folder holding the schema reference (private to the user) and checks it can be trusted.
 * The checks only apply to the default folder: a folder set by the user is used as is.
 * When the check fails a warning is logged and the folder must neither be read nor written.
 *
 * @param dir - The folder holding the schema reference
 * @param isDefaultTmpDir - Whether `dir` is the default folder chosen by core
 * @returns A promise resolving to `true` when the folder can be used
 */
export const ensureSafeDir = async (
  dir: string,
  isDefaultTmpDir: boolean = false,
): Promise<boolean> => {
  if (!isDefaultTmpDir) {
    return true;
  }
  let reason: string | undefined;
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    reason = await getUnsafeDirReason(dir);
  } catch (error: unknown) {
    reason = error instanceof Error ? error.message : String(error);
  }
  if (reason !== undefined) {
    log(
      `The schema reference folder is not used (${reason}). The schema is considered changed.`,
      LogLevel.warn,
    );
  }
  return reason === undefined;
};

const removeQuietly = async (file: string): Promise<void> => {
  try {
    await unlink(file);
  } catch {
    // nothing to remove
  }
};

/**
 * Writes a reference file atomically: to a temporary file, then renamed into place.
 * The rename replaces a symbolic link instead of following it.
 *
 * @param file - The reference file location
 * @param content - The reference content
 */
export const writeReferenceAtomically = async (
  file: string,
  content: string,
): Promise<void> => {
  const tmpFile = `${file}.${process.pid}.tmp`;
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await removeQuietly(tmpFile);
  try {
    await writeFile(tmpFile, content, { flag: "wx" });
    await rename(tmpFile, file);
  } catch (error: unknown) {
    await removeQuietly(tmpFile);
    throw error;
  }
};

const checkSchemaDiff = async (
  schema: GraphQLSchema,
  outputDir: string,
): Promise<boolean> => {
  const schemaRef = join(outputDir, SCHEMA_REF);
  if (await fileExists(schemaRef)) {
    const schemaDiff = await getDiff(schema, schemaRef);
    return schemaDiff.length > 0;
  }
  await writeReferenceAtomically(schemaRef, printSchema(schema));
  return true;
};

const checkSchemaHash = async (
  schema: GraphQLSchema,
  outputDir: string,
): Promise<boolean> => {
  const hashFile = join(outputDir, SCHEMA_HASH_FILE);
  const hashSchema = getSchemaHash(schema);
  if (await fileExists(hashFile)) {
    const hash = await readFile(hashFile, { encoding: "utf8", flag: "r" });
    return hashSchema !== hash;
  }
  await writeReferenceAtomically(hashFile, hashSchema);
  return true;
};

const usesReference = (method: DiffMethodName): boolean => {
  return (
    method.valueOf() === CompareMethod.DIFF.valueOf() ||
    method.valueOf() === CompareMethod.HASH.valueOf()
  );
};

/**
 * Checks if a schema has changed compared to a previous version.
 * Uses either diff or hash-based comparison methods based on the method parameter.
 *
 * @param schema - The current GraphQL schema
 * @param outputDir - Directory where schema or hash files will be saved
 * @param method - Comparison method to use (defaults to DIFF)
 * @param options - Diff options, `isDefaultTmpDir` enables the folder safety checks
 * @returns A promise resolving to a boolean indicating whether the schema has changed
 */
export const checkSchemaChanges: FunctionCheckSchemaChanges = async (
  schema: GraphQLSchema,
  outputDir: string,
  method: DiffMethodName = CompareMethod.DIFF as DiffMethodName,
  options?: DiffOptions,
): Promise<boolean> => {
  if (
    usesReference(method) &&
    !(await ensureSafeDir(outputDir, options?.isDefaultTmpDir))
  ) {
    return true;
  }

  if (method.valueOf() === CompareMethod.DIFF.valueOf()) {
    return checkSchemaDiff(schema, outputDir);
  }

  if (method.valueOf() === CompareMethod.HASH.valueOf()) {
    return checkSchemaHash(schema, outputDir);
  }

  return true;
};

/**
 * Refreshes the stored schema reference (schema copy or hash) with the current schema.
 * Meant to be called after a successful generation, so that unchanged schemas are skipped on later runs.
 *
 * @param schema - The current GraphQL schema
 * @param outputDir - Directory where schema or hash files are saved
 * @param method - Comparison method to use (defaults to DIFF)
 * @param options - Diff options, `isDefaultTmpDir` enables the folder safety checks
 * @returns A promise resolving once the reference is written
 */
export const updateSchemaReference: FunctionUpdateSchemaReference = async (
  schema: GraphQLSchema,
  outputDir: string,
  method: DiffMethodName = CompareMethod.DIFF as DiffMethodName,
  options?: DiffOptions,
): Promise<void> => {
  if (
    !usesReference(method) ||
    !(await ensureSafeDir(outputDir, options?.isDefaultTmpDir))
  ) {
    return;
  }

  if (method.valueOf() === CompareMethod.DIFF.valueOf()) {
    await writeReferenceAtomically(
      join(outputDir, SCHEMA_REF),
      printSchema(schema),
    );
    return;
  }

  await writeReferenceAtomically(
    join(outputDir, SCHEMA_HASH_FILE),
    getSchemaHash(schema),
  );
};
