/**
 * Schema comparison module for GraphQL Markdown.
 * Provides utilities to compare GraphQL schemas and detect changes.
 *
 * Implements the pluggable diff module contract ({@link DiffModule}): core
 * detects the optional exports (`updateSchemaReference`, `getSchemaChanges`,
 * `compareSchemas`) at runtime. The reference storage helpers
 * ({@link ensureSafeDir}, {@link writeReferenceAtomically},
 * {@link printSchemaReference}, {@link getSchemaHash}, {@link SCHEMA_REF},
 * {@link SCHEMA_HASH_FILE}, {@link DirSafety}) are public so other diff
 * modules (e.g. `@graphql-markdown/diff-inspector`) can reuse them.
 *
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
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { createHash, randomBytes } from "node:crypto";

import { loadSchema } from "@graphql-tools/load";
import { printSchemaWithDirectives } from "@graphql-tools/utils";
import { CriticalityLevel, diff, type Change } from "@graphql-inspector/core";
import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";

import type {
  DiffOptions,
  GraphQLSchema,
  SchemaChange,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import { fileExists, readFile } from "@graphql-markdown/utils";

/**
 * File name for storing the schema hash in the reference folder.
 * Public so other diff modules can reuse the same reference layout.
 */
export const SCHEMA_HASH_FILE = ".schema" as const;
/**
 * File name for storing the printed schema reference in the reference folder.
 * Public so other diff modules can reuse the same reference layout.
 */
export const SCHEMA_REF = "schema.graphql" as const;

/**
 * Number of random bytes in the atomic-write tmp-file suffix: 12 hex
 * characters, enough to prevent collisions between concurrent runs sharing
 * the same pid namespace (e.g. containers on one host).
 */
const TMP_FILE_RANDOM_SUFFIX_BYTES = 6;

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
  /** Returns true (changed) — core intercepts NONE before reaching the module */
  NONE = "NONE",
}

/**
 * Prints a schema for change detection, applied directives included.
 * Definition order is kept on purpose: the generated pages list fields,
 * arguments and enum values in that order, so reordering them is a change.
 *
 * Public so other diff modules can produce the same reference content.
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
 * Public so other diff modules can produce the same reference hash.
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
 * Maps a GraphQL Inspector criticality level to the structural
 * {@link SchemaChange} criticality level.
 *
 * Inspector's `NON_BREAKING` level maps to `SAFE`; `BREAKING` and `DANGEROUS`
 * are kept as-is. Any unrecognized level maps to `UNKNOWN` rather than
 * silently defaulting to `SAFE`, so a future Inspector version introducing a
 * new level does not see its changes downplayed.
 *
 * @param level - The GraphQL Inspector criticality level
 * @returns The structural criticality level
 */
const mapCriticalityLevel = (
  level: CriticalityLevel,
): SchemaChange["criticality"]["level"] => {
  switch (level) {
    case CriticalityLevel.Breaking: {
      return "BREAKING";
    }
    case CriticalityLevel.Dangerous: {
      return "DANGEROUS";
    }
    case CriticalityLevel.NonBreaking: {
      return "SAFE";
    }
    default: {
      return "UNKNOWN";
    }
  }
};

/**
 * Maps a GraphQL Inspector {@link Change} to the structural {@link SchemaChange}
 * format used by the pluggable diff module system, so diff modules and their
 * consumers (changelog, hooks) do not depend on the Inspector change shape.
 *
 * @param change - The GraphQL Inspector change to map
 * @returns The change in the structural {@link SchemaChange} format
 */
export const mapChangeToSchemaChange = (change: Change): SchemaChange => {
  const criticality: SchemaChange["criticality"] = {
    level: mapCriticalityLevel(change.criticality.level),
  };
  if (change.criticality.reason !== undefined) {
    criticality.reason = change.criticality.reason;
  }
  return {
    type: change.type as string,
    message: change.message,
    path: change.path,
    criticality,
  };
};

/**
 * Compares two schemas directly and returns the differences in the structural
 * {@link SchemaChange} format.
 *
 * Implements the optional `compareSchemas` export of the {@link DiffModule}
 * contract: unlike {@link getSchemaChanges}, it does not read any stored
 * reference, so callers (e.g. the changelog package) can diff arbitrary
 * schema pairs.
 *
 * @param oldSchema - The baseline GraphQL schema
 * @param newSchema - The GraphQL schema to compare against the baseline
 * @param _options - Reserved module options, currently unused
 * @returns A promise resolving to the list of changes between the two schemas
 */
export const compareSchemas = async (
  oldSchema: GraphQLSchema,
  newSchema: GraphQLSchema,
  _options?: Record<string, unknown>,
): Promise<SchemaChange[]> => {
  const changes = await diff(oldSchema, newSchema);
  return changes.map(mapChangeToSchemaChange);
};

/**
 * Explains why a folder cannot hold the schema reference safely.
 *
 * @param stats - The `lstat` result of the folder
 * @returns The reason, or `undefined` when the folder is safe
 */
// Group-write and other-write bits: either one lets another user alter the cache.
const GROUP_OTHER_WRITE_MODE = 0o022;
// Sticky bit (S_ISVTX): on a world-writable folder (e.g. the OS temp folder),
// only the owner of an entry can rename or delete it, so others cannot swap
// our folders.
const STICKY_MODE = 0o1000;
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

/**
 * Checks the cache root, the outermost folder of the default hierarchy (e.g.
 * the user cache folder or the OS temp folder). It is shared infrastructure,
 * not tool-owned: it is validated but never tightened, and its ownership is
 * not checked (the OS temp folder is root-owned). A world-writable cache root
 * is acceptable only when the sticky bit stops others from renaming our entries.
 *
 * @param stats - The `lstat` result of the cache root folder
 * @returns The reason, or `undefined` when the cache root is acceptable
 */
const getCacheRootUnsafeReason = (stats: Stats): string | undefined => {
  if (stats.isSymbolicLink()) {
    return "it is a symbolic link";
  }
  if (!stats.isDirectory()) {
    return "it is not a directory";
  }
  if (
    (stats.mode & GROUP_OTHER_WRITE_MODE) !== 0 &&
    (stats.mode & STICKY_MODE) === 0
  ) {
    return "it is writable by other users without the sticky bit";
  }
  return undefined;
};

/**
 * Outcome of the folder safety check performed by {@link ensureSafeDir}:
 * - `safe`: the folder can be trusted to hold the schema reference.
 * - `tightened`: the folder had loose permissions and was tightened to
 *   owner-only access; its previous content must not be trusted.
 * - `unsafe`: the folder must neither be read nor written.
 *
 * Public so other diff modules (e.g. `@graphql-markdown/diff-inspector`) can
 * reuse the same reference storage safety rules.
 */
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
 * Only folders within the tool's own cache hierarchy are tightened: the cache
 * root (shared infrastructure) is validated by the caller and never passed here
 * with `allowChmod` set. When `allowChmod` is false, loose permissions are
 * reported as unsafe instead of being tightened.
 *
 * @param dir - The folder to inspect
 * @param allowChmod - Whether this folder may be tightened (tool-owned folders only)
 * @returns The reason the folder is unsafe (if any) and whether it had to be tightened
 */
const inspectDir = async (
  dir: string,
  allowChmod: boolean,
): Promise<Inspection> => {
  const reason = getUnsafeReason(await lstat(dir));
  if (reason !== LOOSE_PERMISSIONS) {
    return { reason, tightened: false };
  }
  if (!allowChmod) {
    return { reason, tightened: false };
  }
  // Re-check immediately before chmod: between the first lstat and the chmod,
  // an attacker could have swapped the folder for a symlink, and chmod follows
  // symlinks. Skip the chmod when the path is now a symlink (defense-in-depth
  // for misconfigured environments; the parent-trust ordering already makes
  // this window hard to hit).
  const preChmodStats = await lstat(dir);
  if (preChmodStats.isSymbolicLink()) {
    return { reason: "it is a symbolic link", tightened: false };
  }
  await chmod(dir, PRIVATE_DIR_MODE);
  return { reason: getUnsafeReason(await lstat(dir)), tightened: true };
};

/**
 * Basename of the tool-owned cache folder: `graphql-markdown` or
 * `graphql-markdown-<uid>`. The checked hierarchy is anchored on it, so
 * folders at any depth below it (e.g. the changelog's extra `changelog`
 * level) are checked with the correct per-level rules.
 */
const TOOL_BASE = /^graphql-markdown(-\d+)?$/;

/**
 * Checks the default folder `<root>/graphql-markdown[-uid]/diff/<id>` (or any
 * deeper folder below the tool-owned base, e.g. `.../diff/<id>/changelog`),
 * from the outermost level inwards: a folder is inspected (and tightened) only
 * once its parent is trusted, so nobody else can swap it between `lstat` and
 * `chmod`. The hierarchy is anchored on the tool-owned base folder: its parent
 * is the cache root (the user cache folder or the sticky OS temp folder), which
 * is validated but never tightened, as it is shared infrastructure the tool
 * does not own. Every level below the cache root is part of the tool's own
 * cache hierarchy and is tightened when found with loose permissions. When the
 * path is not anchored on the tool-owned base (e.g. a relative folder resolving
 * into the cwd), the walk falls back to the fixed 4-level hierarchy.
 *
 * Log messages identify a failing level by its basename only, so absolute paths
 * are not disclosed in logs.
 *
 * @param dir - The folder holding the schema reference (absolute)
 * @param allowChmod - Whether inner levels may be tightened; false for paths
 *   that do not look like the tool's own cache hierarchy (e.g. a single-segment
 *   relative folder resolving into the cwd)
 * @returns The safety outcome, with the reason when unsafe
 */
const checkDirs = async (
  dir: string,
  allowChmod: boolean = true,
): Promise<{ safety: DirSafety; reason?: string }> => {
  // Walk up from `dir` to the tool-owned base folder; its parent is the
  // cache root. Anchoring on the base (rather than a fixed depth) keeps the
  // per-level rules correct at any depth below it.
  const inner: string[] = [dir];
  let cur = dir;
  let baseFound = TOOL_BASE.test(basename(cur));
  while (!baseFound) {
    const parent = dirname(cur);
    if (parent === cur) {
      break; // filesystem root reached without finding the tool-owned base
    }
    inner.unshift(parent);
    cur = parent;
    baseFound = TOOL_BASE.test(basename(cur));
  }
  const levels = baseFound
    ? [dirname(cur), ...inner]
    : [
        dirname(dirname(dirname(dir))),
        dirname(dirname(dir)),
        dirname(dir),
        dir,
      ];
  let tightened = false;
  for (const [index, level] of levels.entries()) {
    const inspection =
      index === 0
        ? {
            reason: getCacheRootUnsafeReason(await lstat(level)),
            tightened: false,
          }
        : await inspectDir(level, allowChmod);
    if (inspection.reason !== undefined) {
      return {
        safety: "unsafe",
        reason: `"${basename(level)}": ${inspection.reason}`,
      };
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
 * Public so other diff modules can apply the same reference folder safety rules.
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
  // Resolve to an absolute path first: a relative `dir` would make the folder
  // walk reach the cwd and its ancestors, which the tool does not own.
  const absoluteDir = resolve(dir);
  // A single-segment relative `dir` (e.g. "output") resolves directly into the
  // cwd; the hierarchy is then not the tool's own cache hierarchy, so nothing
  // is tightened — loose folders are reported as unsafe instead.
  const allowChmod = isAbsolute(dir) || dir.includes("/") || dir.includes("\\");
  let result: { safety: DirSafety; reason?: string };
  try {
    await mkdir(absoluteDir, { recursive: true, mode: 0o700 });
    result = await checkDirs(absoluteDir, allowChmod);
    if (result.safety === "tightened") {
      await clearReferences(absoluteDir);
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
 * Public so other diff modules can write reference files with the same
 * atomicity guarantees.
 *
 * @param file - The reference file location
 * @param content - The reference content
 */
export const writeReferenceAtomically = async (
  file: string,
  content: string,
): Promise<void> => {
  // The random suffix prevents tmp-file collisions between concurrent runs
  // sharing the same pid namespace (e.g. containers on one host).
  const tmpFile = `${file}.${process.pid}.${randomBytes(TMP_FILE_RANDOM_SUFFIX_BYTES).toString("hex")}.tmp`;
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

// References already reported as unloadable, so one run warns once even when
// both `getSchemaChanges` and `checkSchemaChanges` hit the same reference.
// Cleared when the reference is rewritten.
const warnedReferences = new Set<string>();

/**
 * Forgets the unloadable-reference warnings, so the next failure to load a
 * reference warns again. Called when a reference is rewritten (the previous
 * failure no longer applies); without an argument, forgets all of them.
 *
 * Public so other diff modules can reset the state they share through
 * {@link warnUnloadableReference}.
 *
 * @param schemaRef - The reference file to forget; all references when omitted
 */
export const resetUnloadableReferenceWarnings = (schemaRef?: string): void => {
  if (schemaRef === undefined) {
    warnedReferences.clear();
    return;
  }
  warnedReferences.delete(schemaRef);
};

/**
 * Logs a warning when a stored schema reference cannot be loaded.
 * The warning is logged once per reference until it is rewritten, because a
 * run can load the same reference twice (`getSchemaChanges`, then
 * `checkSchemaChanges`).
 *
 * A reference printed from a schema with applied directives but no directive
 * definitions (programmatic schemas, `mapSchema` transforms) is unloadable:
 * `loadSchema` throws "Unknown directive". Without a guard, that poisoned
 * reference crashes every subsequent run until the cache is manually deleted.
 * Callers catch the loading error, log through this helper, and fail open
 * toward regeneration instead of crashing.
 *
 * Public so other diff modules (e.g. `@graphql-markdown/diff-inspector`) can
 * report the same failure the same way.
 *
 * @param schemaRef - The reference file that failed to load
 * @param error - The loading error
 */
export const warnUnloadableReference = (
  schemaRef: string,
  error: unknown,
): void => {
  if (warnedReferences.has(schemaRef)) {
    return;
  }
  warnedReferences.add(schemaRef);
  const reason = error instanceof Error ? error.message : String(error);
  // Log the basename only: absolute paths must not be disclosed in logs.
  log(
    `The stored schema reference "${basename(schemaRef)}" could not be loaded (${reason}). The schema is considered changed and the reference will be regenerated.`,
    LogLevel.warn,
  );
};

const checkSchemaDiff = async (
  schema: GraphQLSchema,
  outputDir: string,
): Promise<boolean> => {
  const schemaRef = join(outputDir, SCHEMA_REF);
  if (await fileExists(schemaRef)) {
    try {
      const schemaDiff = await getDiff(schema, schemaRef);
      return schemaDiff.length > 0;
    } catch (error: unknown) {
      // Fail open toward regeneration: an unloadable reference (e.g. SDL
      // with applied directives but no definitions) must never crash the run.
      warnUnloadableReference(schemaRef, error);
      return true;
    }
  }
  return true;
};

const checkSchemaHash = async (
  schema: GraphQLSchema,
  outputDir: string,
): Promise<boolean> => {
  const hashFile = join(outputDir, SCHEMA_HASH_FILE);
  const hashSchema = getSchemaHash(schema);
  if (await fileExists(hashFile)) {
    try {
      const hash = await readFile(hashFile, { encoding: "utf8", flag: "r" });
      return hashSchema !== hash;
    } catch (error: unknown) {
      // M3: Fail open toward regeneration, same as checkSchemaDiff: an
      // unreadable reference must never crash the run.
      warnUnloadableReference(hashFile, error);
      return true;
    }
  }
  return true;
};

const usesReference = (method: string): boolean => {
  return (
    method.valueOf() === CompareMethod.DIFF.valueOf() ||
    method.valueOf() === CompareMethod.HASH.valueOf()
  );
};

/**
 * Checks if a schema has changed compared to a previous version.
 * Uses either diff or hash-based comparison methods based on the method parameter.
 *
 * Implements the required `checkSchemaChanges` export of the {@link DiffModule}
 * contract. The `method` parameter is the method name string from the diff
 * method configuration (e.g. `CompareMethod.DIFF`), not an opaque type.
 *
 * @param schema - The current GraphQL schema
 * @param outputDir - Directory where schema or hash files will be saved
 * @param method - Comparison method to use (defaults to DIFF)
 * @param options - Diff options, `isDefaultTmpDir` enables the folder safety checks
 * @returns A promise resolving to a boolean indicating whether the schema has changed
 */
export const checkSchemaChanges = async (
  schema: GraphQLSchema,
  outputDir: string,
  method: string = CompareMethod.DIFF,
  options?: DiffOptions,
): Promise<boolean> => {
  if (
    usesReference(method) &&
    (await ensureSafeDir(outputDir, options?.isDefaultTmpDir)) !== "safe"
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
 * Returns the list of changes between the current schema and the stored
 * schema reference, in the structural {@link SchemaChange} format.
 *
 * Implements the optional `getSchemaChanges` export of the {@link DiffModule}
 * contract, used by core for the after-check diff hook. Reuses the same
 * reference and comparison logic as {@link checkSchemaChanges}.
 *
 * Returns `undefined` when no change list can be produced:
 * - the method does not store a schema reference (only `SCHEMA-DIFF` does),
 * - the reference folder failed the safety checks,
 * - no schema reference exists yet (first run), or
 * - the stored reference could not be loaded (e.g. SDL with applied
 *   directives but no directive definitions); the failure is logged and the
 *   comparison fails open toward regeneration.
 *
 * @param schema - The current GraphQL schema
 * @param outputDir - Directory where the schema reference is saved
 * @param method - Comparison method to use (defaults to DIFF)
 * @param options - Diff options, `isDefaultTmpDir` enables the folder safety checks
 * @returns A promise resolving to the list of changes, or `undefined` when
 *   there is no reference to diff against
 */
export const getSchemaChanges = async (
  schema: GraphQLSchema,
  outputDir: string,
  method: string = CompareMethod.DIFF,
  options?: DiffOptions,
): Promise<SchemaChange[] | undefined> => {
  if (method.valueOf() !== CompareMethod.DIFF.valueOf()) {
    return undefined;
  }
  if ((await ensureSafeDir(outputDir, options?.isDefaultTmpDir)) !== "safe") {
    return undefined;
  }
  const schemaRef = join(outputDir, SCHEMA_REF);
  if (!(await fileExists(schemaRef))) {
    return undefined;
  }
  try {
    const changes = await getDiff(schema, schemaRef);
    return changes.map(mapChangeToSchemaChange);
  } catch (error: unknown) {
    // Fail open toward regeneration: an unloadable reference (e.g. SDL with
    // applied directives but no definitions) must never crash the run.
    warnUnloadableReference(schemaRef, error);
    return undefined;
  }
};

/**
 * Refreshes the stored schema reference (schema copy or hash) with the current schema.
 * Meant to be called after a successful generation, so that unchanged schemas are skipped on later runs.
 *
 * Implements the optional `updateSchemaReference` export of the {@link DiffModule}
 * contract. The `method` parameter is the method name string from the diff
 * method configuration (e.g. `CompareMethod.DIFF`), not an opaque type.
 *
 * @param schema - The current GraphQL schema
 * @param outputDir - Directory where schema or hash files are saved
 * @param method - Comparison method to use (defaults to DIFF)
 * @param options - Diff options, `isDefaultTmpDir` enables the folder safety checks
 * @returns A promise resolving once the reference is written
 */
export const updateSchemaReference = async (
  schema: GraphQLSchema,
  outputDir: string,
  method: string = CompareMethod.DIFF,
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

  resetUnloadableReferenceWarnings(join(outputDir, SCHEMA_REF));
  resetUnloadableReferenceWarnings(join(outputDir, SCHEMA_HASH_FILE));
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
