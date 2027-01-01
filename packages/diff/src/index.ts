/**
 * Schema comparison module for GraphQL Markdown.
 * Provides utilities to compare GraphQL schemas and detect changes.
 *
 * Implements the pluggable diff module contract ({@link DiffModule}): core
 * detects the optional exports (`updateSchemaReference`, `getSchemaChanges`,
 * `compareSchemas`) at runtime. The reference storage helpers
 * ({@link ensureReferenceDir}, {@link printSchemaReference},
 * {@link getSchemaHash}, {@link SCHEMA_REF}, {@link SCHEMA_HASH_FILE}) are public so other diff
 * modules (e.g. `@graphql-markdown/diff-inspector`) can reuse them.
 *
 * @module \@graphql-markdown/diff
 */

import { basename, join } from "node:path";
import { createHash } from "node:crypto";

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

import { classifyChange } from "./change-path.ts";

import {
  ensureSafeDir as ensureSafeDirInUtils,
  fileExists,
  readFile,
  writeFileAtomically,
  type DirSafety,
} from "@graphql-markdown/utils";

export { isSchemaChange, pickSchemaChange } from "./schema-change.ts";
export { VERSION } from "./version.ts";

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
    ...classifyChange(change.type as string, change.meta),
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
 * Checks the schema reference folder: see `ensureSafeDir` in
 * `@graphql-markdown/utils`, with the schema reference files cleared when the
 * folder had to be tightened, and a warning logged when the folder is unsafe.
 * Public so other diff modules can apply the same reference folder safety rules.
 *
 * @param dir - The folder holding the schema reference
 * @param enforce - Whether `dir` is the default folder chosen by core (checks are skipped otherwise)
 * @param quiet - Whether to skip the warning when the folder is unsafe (already logged in this run)
 * @returns A promise resolving to the safety outcome
 */
export const ensureReferenceDir = async (
  dir: string,
  enforce: boolean = false,
  quiet: boolean = false,
): Promise<DirSafety> => {
  const { safety, reason } = await ensureSafeDirInUtils(dir, enforce, {
    referenceFiles: [SCHEMA_REF, SCHEMA_HASH_FILE],
  });
  if (safety === "unsafe" && !quiet) {
    log(
      `The schema reference folder is not used (${reason}). The schema is considered changed.`,
      LogLevel.warn,
    );
  }
  return safety;
};

/**
 * Outcome of the folder check, kept for compatibility with `@graphql-markdown/diff` 1.2.0.
 *
 * @deprecated Use `DirSafety` from `@graphql-markdown/utils`; will be removed in a future minor release.
 */
export type { DirSafety };

/**
 * Checks the schema reference folder, as in `@graphql-markdown/diff` 1.2.0.
 *
 * @param dir - The folder holding the schema reference
 * @param isDefaultTmpDir - Whether `dir` is the default folder chosen by core
 * @param quiet - Whether to skip the warning when the folder is unsafe
 * @returns A promise resolving to the safety outcome
 * @deprecated Use `ensureSafeDir` from `@graphql-markdown/utils` (returns `\{ safety, reason \}`); will be removed in a future minor release.
 */
export const ensureSafeDir = async (
  dir: string,
  isDefaultTmpDir: boolean = false,
  quiet: boolean = false,
): Promise<DirSafety> => {
  return ensureReferenceDir(dir, isDefaultTmpDir, quiet);
};

/**
 * Writes a reference file atomically, as in `@graphql-markdown/diff` 1.2.0.
 *
 * @deprecated Use `writeFileAtomically` from `@graphql-markdown/utils`; will be removed in a future minor release.
 */
export const writeReferenceAtomically: (
  file: string,
  content: string,
) => Promise<void> = writeFileAtomically;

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
    (await ensureReferenceDir(outputDir, options?.isDefaultTmpDir)) !== "safe"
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
  if (
    (await ensureReferenceDir(outputDir, options?.isDefaultTmpDir)) !== "safe"
  ) {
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
    (await ensureReferenceDir(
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
    await writeFileAtomically(
      join(outputDir, SCHEMA_REF),
      printSchemaReference(schema),
    );
    return;
  }

  await writeFileAtomically(
    join(outputDir, SCHEMA_HASH_FILE),
    getSchemaHash(schema),
  );
};
