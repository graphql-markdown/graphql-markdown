/**
 * Diff utilities for detecting schema changes between builds.
 *
 * @packageDocumentation
 */
import type {
  DiffMethodName,
  DiffOptions,
  FunctionCheckSchemaChanges,
  FunctionUpdateSchemaReference,
  GraphQLSchema,
  Maybe,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";
import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import { OPTIONAL_DEPENDENCY_RANGES } from "./optional-dependencies.ts";

/**
 * Module for detecting changes in GraphQL schemas.
 * This module provides functionality to compare GraphQL schemas and detect changes.
 *
 * @module diff
 * @category Core
 * @since 1.0.0
 */

/**
 * Determines if there are changes in the GraphQL schema by using a specified diff method and module.
 *
 * @param schema - The GraphQL schema to check for changes.
 * @param tmpDir - The temporary directory to store intermediate files during the diff process.
 * @param diffMethod - The name of the diff method to use. Must be a string or `null`.
 * @param diffModule - The module to import for performing the diff. Defaults to `@graphql-markdown/diff`.
 * @param options - Diff options; `isDefaultTmpDir` tells the diff module `tmpDir` is the default folder, which it then checks. Older diff versions ignore it.
 * @returns A promise that resolves to `true` if changes are detected or if the diff method/module is invalid, otherwise `false`.
 *
 * @example
 * ```typescript
 * import { hasChanges } from "./diff.ts";
 * import { buildSchema } from "graphql";
 *
 * const schema = buildSchema(`
 *   type Query {
 *     hello: String
 *   }
 * `);
 *
 * const changesDetected = await hasChanges(schema, "/tmp", "methodName");
 * console.log(changesDetected); // true or false
 * ```
 *
 * @example Using with a custom diff module
 * ```typescript
 * import { hasChanges } from "./diff.ts";
 *
 * const schema = getMySchema();
 * const result = await hasChanges(
 *   schema,
 *   "/tmp/schema-diff",
 *   "breaking",
 *   "./my-custom-diff-module"
 * );
 * ```
 *
 * @throws Will log a warning if the specified diff module cannot be found.
 * @see {@link DiffMethodName} for available diff methods
 * @see {@link FunctionCheckSchemaChanges} for the signature of the function imported from the diff module
 * @category Schema
 * @since 1.0.0
 */
export const hasChanges = async (
  schema: GraphQLSchema,
  tmpDir: string,
  diffMethod: Maybe<DiffMethodName>,
  diffModule: Maybe<string> = "@graphql-markdown/diff",
  options?: DiffOptions,
): Promise<boolean> => {
  if (typeof diffMethod !== "string" || typeof diffModule !== "string") {
    return true;
  }

  try {
    // Specifier is only known at runtime (optional, user-configurable diff module).
    // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
    // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
    const specifier = runtimeModuleSpecifier(
      diffModule,
      diffModule === "@graphql-markdown/diff"
        ? OPTIONAL_DEPENDENCY_RANGES[diffModule]
        : undefined,
    );
    const {
      checkSchemaChanges,
    }: { checkSchemaChanges: FunctionCheckSchemaChanges } = await import(
      specifier
    );
    return await checkSchemaChanges(schema, tmpDir, diffMethod, {
      ...options,
      saveMissingReference: false,
    });
  } catch {
    log(
      `Cannot find module '${diffModule}' from @graphql-markdown/core!`,
      LogLevel.warn,
    );
    return true;
  }
};

/**
 * Refreshes the stored schema reference after a successful generation, so that
 * later runs compare against the latest schema instead of the first one.
 *
 * Does nothing when the diff method or module is invalid, or when the diff
 * module does not export `updateSchemaReference` (older versions).
 *
 * @param schema - The GraphQL schema that was just documented.
 * @param tmpDir - The temporary directory where the schema reference is stored.
 * @param diffMethod - The name of the diff method to use. Must be a string.
 * @param diffModule - The module to import. Defaults to `@graphql-markdown/diff`.
 * @param options - Diff options; `isDefaultTmpDir` tells the diff module `tmpDir` is the default folder.
 * @returns A promise that resolves once the reference is refreshed or skipped.
 *
 * @see {@link FunctionUpdateSchemaReference} for the signature of the function imported from the diff module
 * @category Schema
 */
export const updateSchemaReference = async (
  schema: GraphQLSchema,
  tmpDir: string,
  diffMethod: Maybe<DiffMethodName>,
  diffModule: Maybe<string> = "@graphql-markdown/diff",
  options?: DiffOptions,
): Promise<void> => {
  if (typeof diffMethod !== "string" || typeof diffModule !== "string") {
    return;
  }

  try {
    const specifier = runtimeModuleSpecifier(
      diffModule,
      diffModule === "@graphql-markdown/diff"
        ? OPTIONAL_DEPENDENCY_RANGES[diffModule]
        : undefined,
    );
    const mod: { updateSchemaReference?: FunctionUpdateSchemaReference } =
      await import(specifier);
    if (typeof mod.updateSchemaReference !== "function") {
      return;
    }
    await mod.updateSchemaReference(schema, tmpDir, diffMethod, options);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    log(
      `Cannot update the schema reference in "${tmpDir}": ${message}`,
      LogLevel.warn,
    );
  }
};
