/**
 * Schema comparison module for GraphQL Markdown.
 * Provides utilities to compare GraphQL schemas and detect changes.
 * @module \@graphql-markdown/diff
 */

import {
  chmod,
  lstat,
  mkdir,
  readdir,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import type { Stats } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";

import { loadSchema } from "@graphql-tools/load";
import { printSchemaWithDirectives } from "@graphql-tools/utils";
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
 * Prints a schema for change detection, applied directives included.
 * Definition order is kept on purpose: the generated pages list fields,
 * arguments and enum values in that order, so reordering them is a change.
 *
 * @param schema - The GraphQL schema to print
 * @returns The SDL of the schema, with applied directives
 */
export const printSchemaReference = (schema: GraphQLSchema): string => {
  return printSchemaWithDirectives(schema);
};

/**
 * Generates a SHA-256 hash for a GraphQL schema, from its SDL with applied directives
 * (see {@link printSchemaReference}).
 *
 * @param schema - The GraphQL schema to generate a hash for
 * @returns A SHA-256 hash string representing the schema
 */
export const getSchemaHash = (schema: GraphQLSchema): string => {
  const printedSchema = printSchemaReference(schema);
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
// Group-write and other-write bits: either one lets another user alter the cache.
const GROUP_OTHER_WRITE_MODE = 0o022;
// Owner-only access (rwx------) so no other user can read or tamper with the cache.
const PRIVATE_DIR_MODE = 0o700;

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
  if ((stats.mode & GROUP_OTHER_WRITE_MODE) !== 0) {
    return LOOSE_PERMISSIONS;
  }
  return undefined;
};

/** Outcome of the folder check: usable, usable but its content is not trusted, or not usable. */
export type DirSafety = "safe" | "tightened" | "unsafe";

interface Inspection {
  reason?: string;
  tightened: boolean;
}

/**
 * Inspects a folder. One we own that is writable by others (it existed before us,
 * as our own folders are created 0o700) is tightened to 0o700 and inspected again.
 * A failing `chmod` rejects, which the caller turns into a refusal.
 *
 * @param dir - The folder to inspect
 * @returns The reason the folder is unsafe (if any) and whether it had to be tightened
 */
const inspectDir = async (dir: string): Promise<Inspection> => {
  const reason = getUnsafeReason(await lstat(dir));
  if (reason !== LOOSE_PERMISSIONS) {
    return { reason, tightened: false };
  }
  await chmod(dir, PRIVATE_DIR_MODE);
  return { reason: getUnsafeReason(await lstat(dir)), tightened: true };
};

/**
 * Checks the default folder `<root>/graphql-markdown[-uid]/diff/<id>`, from the outermost
 * level inwards: a folder is inspected (and tightened) only once its parent is trusted, so
 * nobody else can swap it between `lstat` and `chmod`. The outermost folder sits in the
 * user cache folder, or in the sticky OS temp folder, where others cannot rename our entries.
 *
 * @param dir - The folder holding the schema reference
 * @returns The safety outcome, with the reason when unsafe
 */
const checkDirs = async (
  dir: string,
): Promise<{ safety: DirSafety; reason?: string }> => {
  const levels = [dirname(dirname(dir)), dirname(dir), dir];
  let tightened = false;
  for (const level of levels) {
    const inspection = await inspectDir(level);
    if (inspection.reason !== undefined) {
      return { safety: "unsafe", reason: `"${level}": ${inspection.reason}` };
    }
    tightened ||= inspection.tightened;
  }
  return { safety: tightened ? "tightened" : "safe" };
};

const unlinkIfExists = async (file: string): Promise<void> => {
  try {
    await unlink(file);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
};

/**
 * Deletes the reference files, and the leftovers of an atomic write, from a folder that
 * had to be tightened: someone else may have planted them, and the "tightened" outcome
 * is not stored anywhere, so a later run must not find anything to trust.
 * Rejects when a file cannot be deleted (other than because it is absent).
 *
 * @param dir - The folder holding the schema reference
 */
const clearReferences = async (dir: string): Promise<void> => {
  const leftovers = (await readdir(dir)).filter((name) => {
    return name.endsWith(".tmp");
  });
  await Promise.all(
    [SCHEMA_REF, SCHEMA_HASH_FILE, ...leftovers].map(async (name) => {
      return unlinkIfExists(join(dir, name));
    }),
  );
};

/**
 * Creates the folder holding the schema reference (private to the user) and checks it can be trusted.
 * The checks only apply to the default folder: a folder set by the user is used as is.
 * - `safe`: the folder can be read and written.
 * - `tightened`: a folder had loose permissions, someone else may have planted content,
 *   so the existing reference must not be trusted; writing is fine (the atomic write replaces it).
 * - `unsafe`: a warning is logged and the folder must neither be read nor written.
 *
 * @param dir - The folder holding the schema reference
 * @param isDefaultTmpDir - Whether `dir` is the default folder chosen by core
 * @param quiet - Whether to skip the warning when the folder is unsafe (already logged in this run)
 * @returns A promise resolving to the safety outcome
 */
export const ensureSafeDir = async (
  dir: string,
  isDefaultTmpDir: boolean = false,
  quiet: boolean = false,
): Promise<DirSafety> => {
  if (!isDefaultTmpDir) {
    return "safe";
  }
  let result: { safety: DirSafety; reason?: string };
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    result = await checkDirs(dir);
    if (result.safety === "tightened") {
      await clearReferences(dir);
    }
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    result = { safety: "unsafe", reason };
  }
  if (result.safety === "unsafe" && !quiet) {
    log(
      `The schema reference folder is not used (${result.reason}). The schema is considered changed.`,
      LogLevel.warn,
    );
  }
  return result.safety;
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

/** Message logged once per process when `checkSchemaChanges` saves a missing reference (deprecated behaviour). */
export const SAVE_MISSING_REFERENCE_DEPRECATION =
  '"checkSchemaChanges" saved a missing schema reference: this is deprecated and will be removed in a future version. Pass { saveMissingReference: false } and call "updateSchemaReference" after a successful run instead.' as const;

let hasWarnedSaveMissingReference = false;

const warnSaveMissingReference = (): void => {
  if (hasWarnedSaveMissingReference) {
    return;
  }
  hasWarnedSaveMissingReference = true;
  log(SAVE_MISSING_REFERENCE_DEPRECATION, LogLevel.warn);
};

const checkSchemaDiff = async (
  schema: GraphQLSchema,
  outputDir: string,
  saveMissing: boolean,
): Promise<boolean> => {
  const schemaRef = join(outputDir, SCHEMA_REF);
  if (await fileExists(schemaRef)) {
    const schemaDiff = await getDiff(schema, schemaRef);
    return schemaDiff.length > 0;
  }
  if (saveMissing) {
    warnSaveMissingReference();
    await writeReferenceAtomically(schemaRef, printSchemaReference(schema));
  }
  return true;
};

const checkSchemaHash = async (
  schema: GraphQLSchema,
  outputDir: string,
  saveMissing: boolean,
): Promise<boolean> => {
  const hashFile = join(outputDir, SCHEMA_HASH_FILE);
  const hashSchema = getSchemaHash(schema);
  if (await fileExists(hashFile)) {
    const hash = await readFile(hashFile, { encoding: "utf8", flag: "r" });
    return hashSchema !== hash;
  }
  if (saveMissing) {
    warnSaveMissingReference();
    await writeReferenceAtomically(hashFile, hashSchema);
  }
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
 * @param options - Diff options, `isDefaultTmpDir` enables the folder safety checks.
 * `saveMissingReference` controls whether a missing reference is saved: when omitted
 * (or `true`) it is saved, as before, and a deprecation warning is logged once per process;
 * pass `false` and call {@link updateSchemaReference} after a successful run instead.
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
    (await ensureSafeDir(outputDir, options?.isDefaultTmpDir)) !== "safe"
  ) {
    return true;
  }

  const saveMissing = options?.saveMissingReference !== false;

  if (method.valueOf() === CompareMethod.DIFF.valueOf()) {
    return checkSchemaDiff(schema, outputDir, saveMissing);
  }

  if (method.valueOf() === CompareMethod.HASH.valueOf()) {
    return checkSchemaHash(schema, outputDir, saveMissing);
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
    (await ensureSafeDir(
      outputDir,
      options?.isDefaultTmpDir,
      options?.quiet,
    )) === "unsafe"
  ) {
    return;
  }

  if (method.valueOf() === CompareMethod.DIFF.valueOf()) {
    await writeReferenceAtomically(
      join(outputDir, SCHEMA_REF),
      printSchemaReference(schema),
    );
    return;
  }

  await writeReferenceAtomically(
    join(outputDir, SCHEMA_HASH_FILE),
    getSchemaHash(schema),
  );
};
