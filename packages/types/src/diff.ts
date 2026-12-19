/**
 * Diff module type definitions for GraphQL-Markdown.
 * Contains types for the pluggable diff module system, including the
 * structural schema change representation, diff method configuration,
 * and the diff module contract.
 *
 * @packageDocumentation
 */

import type { GraphQLSchema } from "./graphql.ts";

/**
 * Structural representation of a schema change, independent of any diff implementation.
 * Diff modules translate their native change format (e.g. GraphQL Inspector Change) into this shape.
 */
export interface SchemaChange {
  /** Change type classification (e.g. FIELD_ADDED, TYPE_REMOVED) */
  type: string;
  /** Human-readable description of the change */
  message: string;
  /** Path to the affected entity (e.g. 'Query.field' or 'User') */
  path?: string;
  /** Criticality assessment */
  criticality: {
    /**
     * Criticality level of the change.
     *
     * `UNKNOWN` preserves information when a diff module (e.g. a future
     * GraphQL Inspector version) reports a level this union does not yet
     * know, instead of silently defaulting it to `SAFE`.
     */
    level: "BREAKING" | "DANGEROUS" | "SAFE" | "UNKNOWN";
    /**
     * Optional human-readable justification for the level, mirroring GraphQL
     * Inspector's `criticality.reason`. Diff modules that have no reason
     * leave it unset.
     */
    reason?: string;
  };
}

/**
 * Configuration for the diff method, object form.
 *
 * @remarks
 * Runtime constraints that the type system cannot express: `module` and
 * `method` must be non-empty strings, and `method` must not be `NONE` or
 * `FORCE` — those are core settings, valid only in the string form of
 * `diffMethod` (or via the `force` option). Core's `buildConfig` rejects
 * configurations violating these rules; an object constructed
 * programmatically and passed to a diff-module consumer bypasses that
 * validation and fails at runtime.
 */
export interface DiffMethodConfig {
  /** Module to load (package name or relative path) */
  module: string;
  /** Method name within the module */
  method: string;
  /** Options passed to the module untouched */
  options?: Record<string, unknown>;
}

/**
 * Contract for a diff module. Core detects optional exports at runtime.
 * Only checkSchemaChanges is required; all others are optional.
 */
export interface DiffModule {
  /** Required: returns true if the schema has changed since the last reference */
  checkSchemaChanges: (
    schema: GraphQLSchema,
    dir: string,
    method: string,
    options?: Record<string, unknown>,
  ) => Promise<boolean>;
  /** Optional: refresh the stored reference after successful generation */
  updateSchemaReference?: (
    schema: GraphQLSchema,
    dir: string,
    method: string,
    options?: Record<string, unknown>,
  ) => Promise<void>;
  /** Optional: validate module-specific options, called before first comparison */
  validateOptions?: (method: string, options?: Record<string, unknown>) => void;
  /** Optional: returns the list of changes for afterCheckDiffHook */
  getSchemaChanges?: (
    schema: GraphQLSchema,
    dir: string,
    method: string,
    options?: Record<string, unknown>,
  ) => Promise<SchemaChange[] | undefined>;
  /** Optional: compare two schemas directly, used by the changelog package */
  compareSchemas?: (
    oldSchema: GraphQLSchema,
    newSchema: GraphQLSchema,
    options?: Record<string, unknown>,
  ) => Promise<SchemaChange[]>;
  /**
   * Optional: returns a hash of the schema, used by core's watch mode to
   * detect changes between polls. A module able to hash the schema itself
   * (e.g. SDL with applied directives, which `printSchema` omits) is
   * preferred over core's printed-SDL fallback hash.
   */
  getSchemaHash?: (schema: GraphQLSchema) => string;
}

/**
 * Runtime guard signature for validating an unknown value against the
 * {@link DiffModule} contract.
 *
 * @remarks
 * Diff modules are loaded dynamically (user-configurable module specifier),
 * so the loading boundary cannot rely on a compile-time cast alone. Core
 * implements a function of this type (e.g. `validateDiffModule`) to check
 * that a loaded module exports a `checkSchemaChanges` function before
 * trusting it as a {@link DiffModule}.
 */
export type DiffModuleGuard = (mod: unknown) => mod is DiffModule;
