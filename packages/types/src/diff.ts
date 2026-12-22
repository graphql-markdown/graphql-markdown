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
 * Structured location of the entity a {@link SchemaChange} affects, so
 * consumers do not have to parse the free-form `path` string.
 *
 * - `type`: a named type (object, interface, union, enum, scalar, input).
 * - `member`: a field, input field or enum value of a type.
 * - `argument`: an argument of a field (`member`) of a type.
 * - `directive`: a directive definition, optionally one of its arguments.
 * - `schema`: the schema definition itself (e.g. root operation types).
 */
export type SchemaChangePath =
  | { kind: "argument"; type: string; member: string; argument: string }
  | { kind: "directive"; directive: string; argument?: string }
  | { kind: "member"; type: string; member: string }
  | { kind: "schema" }
  | { kind: "type"; type: string };

/**
 * Normalized nature of a {@link SchemaChange}, independent of the diff
 * module's own change type names.
 *
 * - `added` / `removed`: the targeted entity was added or removed.
 * - `changed`: the targeted entity was modified (type, default value, applied directive...).
 * - `description`: only a description changed.
 * - `deprecation`: only the deprecation status or reason changed.
 */
export type SchemaChangeCategory =
  "added" | "changed" | "deprecation" | "description" | "removed";

/** Badge shown on a type or member that is new or updated in a schema version. */
export type ChangeBadge = "new" | "updated";

/**
 * Lookup of the {@link ChangeBadge} of the types and members of a schema
 * version.
 *
 * - `types`: type name to the badge of the type itself.
 * - `members`: type name to a map of member name to the badge of that member.
 */
export interface ChangeBadgeIndex {
  readonly types: ReadonlyMap<string, ChangeBadge>;
  readonly members: ReadonlyMap<string, ReadonlyMap<string, ChangeBadge>>;
}

/**
 * Lookup of the {@link ChangeBadge} of a schema entity, keyed by the identity
 * of the GraphQL schema object (type, field, input field or enum value).
 * Compatible with `ReadonlyMap` and `WeakMap`.
 */
export interface ChangeBadgeLookup {
  get: (entity: object) => ChangeBadge | undefined;
}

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
  /**
   * Structured location of the affected entity. Left unset by diff modules
   * that cannot provide it, or for change types they do not know.
   */
  changePath?: SchemaChangePath;
  /**
   * Normalized nature of the change. Left unset by diff modules that cannot
   * provide it, or for change types they do not know.
   */
  category?: SchemaChangeCategory;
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
