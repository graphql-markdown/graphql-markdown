/**
 * The diff module of the package (see the {@link DiffModule} contract). The
 * documentation is outdated when the schema differs from the last generated one,
 * recorded in the reference folder. Without a record (fresh CI checkout), the
 * schema is compared with the one committed at the `ref` option.
 *
 * The record is a hash, as well as the printed schema when another diff module
 * left one in the folder: both have to match.
 *
 * No state is kept between the calls: `getSchemaChanges` is silent and
 * `checkSchemaChanges`, which core calls when it returns `undefined`, logs the
 * warnings.
 *
 * @module
 */

import { join } from "node:path";

import {
  CompareMethod,
  compareSchemas,
  ensureReferenceDir,
  getSchemaHash,
  printSchemaReference,
  SCHEMA_HASH_FILE,
  SCHEMA_REF,
  updateSchemaReference as updateReference,
  warnUnloadableReference,
} from "@graphql-markdown/diff";
import { log, LogLevel } from "@graphql-markdown/logger";
import type {
  DiffOptions,
  GraphQLSchema,
  SchemaChange,
} from "@graphql-markdown/types";
import {
  fileExists,
  readFile,
  writeFileAtomically,
} from "@graphql-markdown/utils";

import { isSafeRef } from "./git/adapter.ts";
import { loadSchemaFromRef } from "./git/schema-at-ref.ts";
import { listPointers, toUrlOrigin, URL_SCHEME } from "./schema/location.ts";
import { isExclusion, NEGATION_PREFIX } from "./schema/matcher.ts";

/** Name of the package, as shown in the errors. */
const MODULE_NAME: string = "@graphql-markdown/diff-git";

/** The only comparison method this module supports. */
const SCHEMA_DIFF_METHOD: string = "SCHEMA-DIFF";

/** The user option (`ref`) and the ones core adds. */
const ALLOWED_OPTIONS: ReadonlySet<string> = new Set([
  "isDefaultTmpDir",
  "quiet",
  "ref",
  "schemaLocation",
]);

/** The options of the module, merged by core with its own. */
interface DiffGitOptions extends DiffOptions {
  /** Branch, tag or commit sha the schema is compared with. */
  ref?: unknown;
}

/** What the record of the last generated schema tells. */
type RecordState = "different" | "none" | "same" | "unsafe";

/** The comparison with the ref, or why it cannot be made. */
type RefComparison =
  { changed: boolean; changes: SchemaChange[] } | { reason: string };

/**
 * Gets the `ref` option.
 *
 * @param options - The module options
 * @returns The ref
 * @throws TypeError when it is not a string
 * @throws Error when it is empty or unsafe
 */
const readRef = (options?: DiffGitOptions): string => {
  const ref = options?.ref;
  if (typeof ref !== "string") {
    throw new TypeError(
      `"${MODULE_NAME}" requires the option "ref": a branch, tag or commit sha, e.g. "origin/main".`,
    );
  }
  if (!isSafeRef(ref)) {
    throw new Error(
      `"${MODULE_NAME}" option "ref" is not a valid branch, tag or commit sha.`,
    );
  }
  return ref;
};

/**
 * Refuses the schema locations that are not files of the repository.
 *
 * @param schemaLocation - The configured schema location
 * @throws Error when it is missing or holds a URL
 */
const assertLocalLocation = (schemaLocation: unknown): void => {
  if (schemaLocation === undefined) {
    throw new Error(
      `"${MODULE_NAME}" did not receive the schema location: update @graphql-markdown/core.`,
    );
  }
  for (const pointer of listPointers(schemaLocation)) {
    const location = isExclusion(pointer)
      ? pointer.slice(NEGATION_PREFIX.length)
      : pointer;
    if (URL_SCHEME.test(location)) {
      throw new Error(
        `"${MODULE_NAME}" only supports schema files committed to the repository, got the URL "${toUrlOrigin(location)}". Use "@graphql-markdown/diff" for remote schemas.`,
      );
    }
  }
};

/**
 * Validates the module options, called by core before the first comparison.
 *
 * Implements the optional `validateOptions` export of the {@link DiffModule}
 * contract.
 *
 * @param method - The method name from the diff method configuration
 * @param options - The user-declared module options, merged with core's
 * @throws TypeError when `ref` is not a string
 * @throws Error when the method is not `SCHEMA-DIFF`, an option is unknown,
 *   `ref` is unsafe, or the schema location is missing or holds a URL
 */
export const validateOptions = (
  method: string,
  options?: Record<string, unknown>,
): void => {
  if (method !== SCHEMA_DIFF_METHOD) {
    throw new Error(
      `"${MODULE_NAME}" only supports the "${SCHEMA_DIFF_METHOD}" method, got "${method}".`,
    );
  }
  const unknownOption = Object.keys(options ?? {}).find((name) => {
    return !ALLOWED_OPTIONS.has(name);
  });
  if (unknownOption !== undefined) {
    throw new Error(
      `"${MODULE_NAME}" does not support the option "${unknownOption}".`,
    );
  }
  readRef(options);
  assertLocalLocation((options as DiffGitOptions).schemaLocation);
};

/**
 * Tells whether a file of the record holds what is expected of the schema.
 *
 * @param file - The file of the record
 * @param expected - The content matching the schema
 * @param quiet - Whether to skip the warning when it cannot be read
 * @returns A promise resolving to `false` for another or unreadable content
 */
const holds = async (
  file: string,
  expected: string,
  quiet: boolean,
): Promise<boolean> => {
  try {
    return (await readFile(file, { encoding: "utf8" })) === expected;
  } catch (error: unknown) {
    if (!quiet) {
      warnUnloadableReference(file, error);
    }
    return false;
  }
};

/**
 * Compares the schema with the files of the record.
 *
 * @param schema - The current schema
 * @param dir - The reference folder
 * @param quiet - Whether to skip the warnings
 * @returns A promise resolving to what the files tell
 */
const checkRecordFiles = async (
  schema: GraphQLSchema,
  dir: string,
  quiet: boolean,
): Promise<Exclude<RecordState, "unsafe">> => {
  // Written by the other diff modules, which leave the hash untouched.
  const refFile = join(dir, SCHEMA_REF);
  const hashFile = join(dir, SCHEMA_HASH_FILE);
  const hasRef = await fileExists(refFile);
  const hasHash = await fileExists(hashFile);
  if (!hasRef && !hasHash) {
    return "none";
  }
  const isSame =
    (!hasRef || (await holds(refFile, printSchemaReference(schema), quiet))) &&
    (!hasHash || (await holds(hashFile, getSchemaHash(schema), quiet)));
  return isSame ? "same" : "different";
};

/**
 * Compares the schema with the record of the last generated one. A folder that
 * had to be tightened has lost its record: an empty one, matching no schema, is
 * written until the next generation.
 *
 * @param schema - The current schema
 * @param dir - The reference folder
 * @param options - The module options
 * @param quiet - Whether to skip the warnings
 * @returns A promise resolving to what the record tells
 */
const readRecord = async (
  schema: GraphQLSchema,
  dir: string,
  options: DiffGitOptions | undefined,
  quiet: boolean,
): Promise<RecordState> => {
  const safety = await ensureReferenceDir(dir, options?.isDefaultTmpDir, quiet);
  if (safety === "unsafe") {
    return "unsafe";
  }
  if (safety === "tightened") {
    await writeFileAtomically(join(dir, SCHEMA_HASH_FILE), "");
  }
  return checkRecordFiles(schema, dir, quiet);
};

/**
 * Compares the schema with the one committed at the ref.
 *
 * @param schema - The current schema
 * @param options - The module options
 * @returns A promise resolving to the comparison, or to why the ref cannot be
 *   read
 */
const compareWithRef = async (
  schema: GraphQLSchema,
  options?: DiffGitOptions,
): Promise<RefComparison> => {
  const result = await loadSchemaFromRef(
    readRef(options),
    options?.schemaLocation,
  );
  if ("reason" in result) {
    return result;
  }
  const changes = await compareSchemas(result.schema, schema);
  // Reordered definitions are no change, but reorder the generated pages.
  const changed =
    changes.length > 0 ||
    getSchemaHash(result.schema) !== getSchemaHash(schema);
  return { changed, changes };
};

/**
 * Checks whether the documentation is out of date.
 *
 * Implements the required `checkSchemaChanges` export of the {@link DiffModule}
 * contract. The ref is only read when there is no record of the last generated
 * schema.
 *
 * @param schema - The current schema
 * @param outputDir - The reference folder
 * @param _method - The method name, checked by {@link validateOptions}
 * @param options - The module options
 * @returns A promise resolving to `true` when the schema changed or cannot be
 *   compared (with a warning)
 */
export const checkSchemaChanges = async (
  schema: GraphQLSchema,
  outputDir: string,
  _method: string,
  options?: Record<string, unknown>,
): Promise<boolean> => {
  const record = await readRecord(schema, outputDir, options, false);
  if (record !== "none") {
    return record !== "same";
  }
  const comparison = await compareWithRef(schema, options);
  if ("reason" in comparison) {
    log(
      `Cannot compare the schema with "${readRef(options)}": ${comparison.reason}. The documentation is regenerated.`,
      LogLevel.warn,
    );
    return true;
  }
  return comparison.changed;
};

/**
 * Returns the changes of the schema against the ref.
 *
 * Implements the optional `getSchemaChanges` export of the {@link DiffModule}
 * contract. Core trusts any list, an empty one meaning unchanged.
 *
 * @param schema - The current schema
 * @param outputDir - The reference folder
 * @param _method - The method name, checked by {@link validateOptions}
 * @param options - The module options
 * @returns A promise resolving to an empty list for an unchanged schema, to the
 *   changes against the ref for a changed one, or to `undefined` when
 *   {@link checkSchemaChanges} has to decide: unsafe folder, unreadable ref, or
 *   a change without any to list (reordering, or a schema differing from the
 *   record but not from the ref)
 */
export const getSchemaChanges = async (
  schema: GraphQLSchema,
  outputDir: string,
  _method: string,
  options?: Record<string, unknown>,
): Promise<SchemaChange[] | undefined> => {
  const record = await readRecord(schema, outputDir, options, true);
  if (record === "unsafe") {
    return undefined;
  }
  if (record === "same") {
    return [];
  }
  const comparison = await compareWithRef(schema, options);
  if ("reason" in comparison) {
    return undefined;
  }
  const isChanged = comparison.changed || record === "different";
  if (comparison.changes.length === 0 && isChanged) {
    return undefined;
  }
  return comparison.changes;
};

/**
 * Records the schema that was just documented.
 *
 * Implements the optional `updateSchemaReference` export of the
 * {@link DiffModule} contract.
 *
 * @param schema - The documented schema
 * @param outputDir - The reference folder
 * @param _method - The method name, checked by {@link validateOptions}
 * @param options - The module options
 * @returns A promise resolving once the record is written
 */
export const updateSchemaReference = async (
  schema: GraphQLSchema,
  outputDir: string,
  _method: string,
  options?: Record<string, unknown>,
): Promise<void> => {
  const { isDefaultTmpDir, quiet } = (options ?? {}) as DiffOptions;
  const referenceOptions = { isDefaultTmpDir, quiet };
  await updateReference(
    schema,
    outputDir,
    CompareMethod.HASH,
    referenceOptions,
  );
  // Kept up to date for the diff module that wrote it, never created here.
  if (await fileExists(join(outputDir, SCHEMA_REF))) {
    await updateReference(
      schema,
      outputDir,
      CompareMethod.DIFF,
      referenceOptions,
    );
  }
};
