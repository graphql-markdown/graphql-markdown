/**
 * Diff utilities for detecting schema changes between builds.
 *
 * Diffing is delegated to a pluggable diff module, configured through the
 * `diffMethod` option ({@link DiffMethodConfig}). Core loads the configured
 * module lazily on the first diff check and detects its optional exports
 * (`updateSchemaReference`, `validateOptions`, `getSchemaChanges`) at runtime.
 * There is no default module: a module that cannot be loaded is an error.
 *
 * @packageDocumentation
 */
import type {
  DiffMethodConfig,
  DiffMethodName,
  DiffModule,
  DiffOptions,
  FunctionCheckSchemaChanges,
  FunctionUpdateSchemaReference,
  GraphQLSchema,
  Maybe,
  SchemaChange,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";
import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import { validateModuleSpecifierScheme } from "../config/index.ts";
import { DiffModuleLoadError } from "./errors.ts";

export { DiffModuleLoadError };

/**
 * Maximum number of entries in {@link moduleCache} and {@link validatedOptions}
 * before the oldest entries are evicted, bounding memory growth in long-running
 * processes (e.g. watch mode) that see many distinct configurations.
 * @internal
 */
const MAX_CACHE_ENTRIES = 50;

/**
 * Serializes a cache key tuple safely. `JSON.stringify` throws on circular
 * structures and silently collides on some values (`undefined` object values
 * are dropped, `undefined` array entries become `null`, `NaN`/`Infinity`
 * become `null`); a throw here must not crash the diff check, so fall back to
 * a string representation that still distinguishes the common cases.
 *
 * @internal
 */
const UNDEFINED_SENTINEL = "__graphql_markdown_undefined__";

const safeCacheKey = (parts: unknown[]): string => {
  try {
    // L6: a replacer maps `undefined` to a sentinel string so that
    // `{ a: undefined }` and `{}` (or `[undefined]` and `[null]`) no longer
    // collide on the same validation cache key. A genuine string equal to
    // the sentinel would collide — accepted: a collision only means
    // validateOptions runs one extra time.
    return JSON.stringify(parts, (_key, value: unknown) => {
      return value === undefined ? UNDEFINED_SENTINEL : value;
    });
  } catch {
    // Circular structure or non-serializable value: fall back to a
    // per-part string representation. Object identity is not tracked (a
    // WeakMap keyed by each part would grow unboundedly), so distinct
    // circular objects may collide — acceptable for a validation cache
    // where a collision only means validateOptions runs one extra time.
    return parts
      .map((part) => {
        try {
          return String(part);
        } catch {
          return Object.prototype.toString.call(part);
        }
      })
      .join("::");
  }
};

/**
 * Evicts the oldest entries of a Map/Set-like cache when it exceeds
 * {@link MAX_CACHE_ENTRIES}.
 *
 * @internal
 */
const evictOldest = (cache: Map<string, unknown> | Set<string>): void => {
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
};

/**
 * Module for detecting changes in GraphQL schemas.
 * This module provides functionality to compare GraphQL schemas and detect changes.
 *
 * @module diff
 * @category Core
 * @since 1.0.0
 */

/**
 * Result of a schema change check against the configured diff module.
 *
 * @category Schema
 */
export interface SchemaChangeCheck {
  /** `true` when the schema changed since the stored reference. */
  changed: boolean;
  /**
   * The changes reported by the diff module's optional `getSchemaChanges`
   * export, when available.
   */
  changes?: SchemaChange[];
  /**
   * The loaded diff module, so callers can detect optional capabilities
   * (e.g. `typeof mod.updateSchemaReference === "function"`). Absent when no
   * module was loaded.
   */
  module?: DiffModule;
}

// Loaded modules, keyed by resolved specifier: the import() of a given module
// happens once, on the first diff check that needs it.
const moduleCache = new Map<string, Promise<DiffModule>>();

// (module, method, options) tuples whose `validateOptions` already ran, so it
// is called before the first comparison only.
const validatedOptions = new Set<string>();

/**
/**
 * Merges the user-declared diff options with the core-level ones
 * (`isDefaultTmpDir`).
 *
 * @internal
 */
const mergeOptions = (
  config: DiffMethodConfig,
  options?: DiffOptions,
): Record<string, unknown> | undefined => {
  const merged: Record<string, unknown> = {
    ...config.options,
    ...options,
  };
  return Object.keys(merged).length === 0 ? undefined : merged;
};

/**
 * Loads the configured diff module, lazily and once per module specifier.
 *
 * The module must export a `checkSchemaChanges` function. When it exports
 * `validateOptions`, that function is called before the first comparison of
 * each (module, method, options) combination.
 *
 * @param config - The diff method configuration naming the module to load.
 * @returns The loaded module, typed against the {@link DiffModule} contract.
 * @throws Error when the module cannot be loaded or does not honor the contract.
 *
 * @category Schema
 */
export const loadDiffModule = async (
  config: DiffMethodConfig,
  options?: DiffOptions,
): Promise<DiffModule> => {
  // Defense in depth: getDiffMethod validates the specifier during config
  // parsing, but a config object can also reach here programmatically,
  // bypassing buildConfig. A URL scheme would make import() execute inline
  // or remote code; absolute paths stay allowed for programmatic use.
  validateModuleSpecifierScheme(config.module, "diffMethod.module");

  // Specifier is only known at runtime (user-configurable diff module).
  // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
  // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(config.module);

  let pending = moduleCache.get(specifier);
  if (pending === undefined) {
    pending = import(specifier) as Promise<DiffModule>;
    moduleCache.set(specifier, pending);
    evictOldest(moduleCache);
  }

  let mod: DiffModule;
  try {
    mod = await pending;
  } catch (error: unknown) {
    // Do not cache a failure: a later check may succeed once the module is
    // installed or fixed. M7: only delete the entry if it is still the promise
    // that just failed — another caller may have already replaced it with a
    // fresh entry after a prior failure.
    if (moduleCache.get(specifier) === pending) {
      moduleCache.delete(specifier);
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new DiffModuleLoadError(config.module, message, { cause: error });
  }

  if (typeof mod.checkSchemaChanges !== "function") {
    throw new TypeError(
      `Module '${config.module}' does not export a 'checkSchemaChanges' function: it is not a valid diff module.`,
    );
  }

  if (typeof mod.validateOptions === "function") {
    // M5: validate the same merged options that checkSchemaChanges receives,
    // so a module never validates different options than it executes with.
    const mergedOptions = mergeOptions(config, options);
    const key = safeCacheKey([specifier, config.method, mergedOptions]);
    if (!validatedOptions.has(key)) {
      mod.validateOptions(config.method, mergedOptions);
      validatedOptions.add(key);
      evictOldest(validatedOptions);
    }
  }

  return mod;
};

/**
 * M6: fail toward regeneration, not staleness. A non-boolean return means the
 * module is broken; treating it as "changed" triggers a regeneration rather
 * than silently serving stale docs.
 *
 * @param rawChanged - The value returned by `checkSchemaChanges`.
 * @param moduleName - The diff module name, for the warning.
 * @returns The boolean result, or `true` when the value is not a boolean.
 * @internal
 */
const normalizeChanged = (rawChanged: unknown, moduleName: string): boolean => {
  if (typeof rawChanged === "boolean") {
    return rawChanged;
  }
  log(
    `Diff module '${moduleName}' checkSchemaChanges returned a non-boolean value (${typeof rawChanged}): treating the schema as changed.`,
    LogLevel.warn,
  );
  return true;
};

/**
 * Determines if there are changes in the GraphQL schema by using the
 * configured diff module.
 *
 * The module is loaded lazily on the first check. A module that cannot be
 * loaded throws (there is no silent fallback).
 *
 * When the module exports `getSchemaChanges`, it is called first: a
 * non-undefined result (a change list) lets the boolean be derived directly
 * (non-empty means changed), avoiding a second diff run. An `undefined`
 * result is ambiguous (no reference yet, unloadable reference, or a method
 * that produces no change list such as `SCHEMA-HASH`), so the boolean falls
 * back to `checkSchemaChanges` in that case.
 *
 * @param schema - The GraphQL schema to check for changes.
 * @param tmpDir - The temporary directory to store intermediate files during the diff process.
 * @param config - The diff method configuration (module, method, options).
 * @param options - Diff options; `isDefaultTmpDir` tells the diff module `tmpDir` is the default folder, which it then checks. Older diff versions ignore it.
 * @returns A promise that resolves to the check result: whether changes were
 *   detected, the reported changes when available, and the loaded module.
 *
 * @example
 * ```typescript
 * import { checkSchemaChanges } from "./index.ts";
 * import { buildSchema } from "graphql";
 *
 * const schema = buildSchema(`
 *   type Query {
 *     hello: String
 *   }
 * `);
 *
 * const result = await checkSchemaChanges(schema, "/tmp", {
 *   module: "@graphql-markdown/diff",
 *   method: "SCHEMA-DIFF",
 * });
 * console.log(result.changed); // true or false
 * ```
 *
 * @throws Error when the configured module cannot be loaded or is invalid.
 * @see {@link DiffMethodConfig} for the configuration shape
 * @see {@link DiffModule} for the contract implemented by diff modules
 * @category Schema
 */
export const checkSchemaChanges = async (
  schema: GraphQLSchema,
  tmpDir: string,
  config: DiffMethodConfig,
  options?: DiffOptions,
): Promise<SchemaChangeCheck> => {
  const mod = await loadDiffModule(config, options);
  const mergedOptions = mergeOptions(config, options);

  // M4: avoid running the diff twice. When the module exports
  // getSchemaChanges, call it first. A non-undefined result (an array of
  // changes) lets us derive the boolean directly (length > 0 means changed)
  // without a second diff run. An undefined result is ambiguous — it can
  // mean "no reference yet" (→ changed), "unloadable reference" (→ changed),
  // or "this method produces no change list" (e.g. SCHEMA-HASH, where the
  // boolean must come from checkSchemaChanges) — so we fall back to
  // checkSchemaChanges for the boolean in that case. When getSchemaChanges
  // is not exported at all, checkSchemaChanges is the only option.
  let changes: SchemaChange[] | undefined;
  if (typeof mod.getSchemaChanges === "function") {
    changes = await mod.getSchemaChanges(
      schema,
      tmpDir,
      config.method,
      mergedOptions,
    );
    if (changes !== undefined) {
      return { changed: changes.length > 0, changes, module: mod };
    }
  }

  const rawChanged = await mod.checkSchemaChanges(
    schema,
    tmpDir,
    config.method,
    mergedOptions,
  );

  // M6: fail toward regeneration, not staleness. A non-boolean return means
  // the module is broken; treating it as "changed" triggers a regeneration
  // rather than silently serving stale docs.
  const changed = normalizeChanged(rawChanged, config.module);

  return { changed, changes, module: mod };
};

/** Warns that a schema reference could not be refreshed. */
const warnReferenceNotUpdated = (tmpDir: string, error: unknown): void => {
  const message = error instanceof Error ? error.message : String(error);
  log(
    `Cannot update the schema reference in "${tmpDir}": ${message}`,
    LogLevel.warn,
  );
};

/**
 * Refreshes the stored schema reference after a successful generation, so that
 * later runs compare against the latest schema instead of the first one.
 *
 * Does nothing when the diff module does not export `updateSchemaReference`.
 * Errors are logged as warnings: a reference that fails to refresh only means
 * the next run regenerates again, it must not fail a successful generation.
 *
 * @param schema - The GraphQL schema that was just documented.
 * @param tmpDir - The temporary directory where the schema reference is stored.
 * @param config - The diff method configuration (module, method, options).
 * @param options - Diff options; `isDefaultTmpDir` tells the diff module `tmpDir` is the default folder.
 * @returns A promise that resolves once the reference is refreshed or skipped.
 *
 * @see {@link DiffModule} for the contract implemented by diff modules
 * @category Schema
 */
export const refreshSchemaReference = async (
  schema: GraphQLSchema,
  tmpDir: string,
  config: DiffMethodConfig,
  options?: DiffOptions,
): Promise<void> => {
  try {
    const mod = await loadDiffModule(config, options);
    if (typeof mod.updateSchemaReference !== "function") {
      return;
    }
    await mod.updateSchemaReference(
      schema,
      tmpDir,
      config.method,
      mergeOptions(config, options),
    );
  } catch (error: unknown) {
    warnReferenceNotUpdated(tmpDir, error);
  }
};

/** Diff module of the functions published by 1.29.0, when none is named. */
const LEGACY_DIFF_MODULE = "@graphql-markdown/diff" as const;

/** What the functions published by 1.29.0 call in a diff module. */
interface LegacyDiffModule {
  checkSchemaChanges: FunctionCheckSchemaChanges;
  updateSchemaReference?: FunctionUpdateSchemaReference;
}

/**
 * Determines if there are changes in the GraphQL schema.
 *
 * @param schema - The GraphQL schema to check for changes.
 * @param tmpDir - The folder where the schema reference is stored.
 * @param diffMethod - The name of the diff method.
 * @param diffModule - The diff module to load.
 * @param options - Diff options passed to the diff module.
 * @returns `true` if the schema changed, or if it cannot be compared: the diff
 *   method or module is not a string, or the module fails (with a warning).
 *
 * @deprecated Use {@link checkSchemaChanges}.
 * @category Schema
 */
export const hasChanges = async (
  schema: GraphQLSchema,
  tmpDir: string,
  diffMethod: Maybe<DiffMethodName>,
  diffModule: Maybe<string> = LEGACY_DIFF_MODULE,
  options?: DiffOptions,
): Promise<boolean> => {
  if (typeof diffMethod !== "string" || typeof diffModule !== "string") {
    return true;
  }
  try {
    // Calls the module directly, without the checks of loadDiffModule(): the
    // published function returns what the module returns.
    const specifier = runtimeModuleSpecifier(diffModule);
    const mod = (await import(specifier)) as LegacyDiffModule;
    return await mod.checkSchemaChanges(schema, tmpDir, diffMethod, options);
  } catch {
    log(
      `Cannot find module '${diffModule}' from @graphql-markdown/core!`,
      LogLevel.warn,
    );
    return true;
  }
};

/**
 * Refreshes the stored schema reference. Does nothing when the diff method or
 * module is not a string.
 *
 * @param schema - The GraphQL schema that was just documented.
 * @param tmpDir - The folder where the schema reference is stored.
 * @param diffMethod - The name of the diff method.
 * @param diffModule - The diff module to load.
 * @param options - Diff options passed to the diff module.
 *
 * @deprecated Use {@link refreshSchemaReference}.
 * @category Schema
 */
export const updateSchemaReference = async (
  schema: GraphQLSchema,
  tmpDir: string,
  diffMethod: Maybe<DiffMethodName>,
  diffModule: Maybe<string> = LEGACY_DIFF_MODULE,
  options?: DiffOptions,
): Promise<void> => {
  if (typeof diffMethod !== "string" || typeof diffModule !== "string") {
    return;
  }
  try {
    const specifier = runtimeModuleSpecifier(diffModule);
    const mod = (await import(specifier)) as LegacyDiffModule;
    if (typeof mod.updateSchemaReference !== "function") {
      return;
    }
    await mod.updateSchemaReference(schema, tmpDir, diffMethod, options);
  } catch (error: unknown) {
    warnReferenceNotUpdated(tmpDir, error);
  }
};
