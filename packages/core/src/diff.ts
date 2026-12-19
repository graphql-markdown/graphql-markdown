/**
 * Diff utilities for detecting schema changes between builds.
 *
 * Diffing is delegated to a pluggable diff module, configured through the
 * `diffMethod` option ({@link DiffMethodConfig}). Core loads the configured
 * module lazily on the first diff check and detects its optional exports
 * (`updateSchemaReference`, `validateOptions`, `getSchemaChanges`) at runtime.
 * There is no default module: a module that cannot be loaded is an error,
 * except for the legacy string form of `diffMethod`, which implicitly loads
 * the optional `@graphql-markdown/diff` package and falls back to
 * warn-and-regenerate when that package is not installed.
 *
 * @packageDocumentation
 */
import type {
  DiffMethodConfig,
  DiffModule,
  DiffOptions,
  GraphQLSchema,
  SchemaChange,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";
import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import {
  isLegacyDiffMethodConfig,
  validateModuleSpecifierScheme,
} from "./config.ts";
import { OPTIONAL_DEPENDENCY_RANGES } from "./optional-dependencies.ts";

/**
 * Legacy diff module implicitly loaded by the string form of `diffMethod`.
 * Mirrors `LEGACY_DIFF_MODULE` in config.ts (not exported to keep the public
 * API surface minimal).
 * @internal
 */
const LEGACY_DIFF_MODULE = "@graphql-markdown/diff";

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
   * module was loaded: the legacy string form of `diffMethod` falls back to
   * "changed" when its implicit module is not installed.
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
 * Error thrown when the configured diff module cannot be imported, as opposed
 * to a module that loads but does not honor the {@link DiffModule} contract.
 * {@link hasChanges} tells the two apart to preserve the legacy string form's
 * warn-and-regenerate fallback for its implicit module only, and
 * `resolveSchemaHasher` classifies the load failure on the error type and the
 * cause's code rather than on the message (the message always starts with
 * "Cannot find module", so message matching cannot distinguish "not
 * installed" from other load failures).
 *
 * Exported for call sites that classify the failure (e.g. watch/schema-hash);
 * not part of the public API.
 * @internal
 */
export class DiffModuleLoadError extends Error {
  public constructor(module: string, detail: string, options?: ErrorOptions) {
    super(
      `Cannot find module '${module}' from @graphql-markdown/core: ${detail}`,
      options,
    );
    this.name = "DiffModuleLoadError";
  }
}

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

  // L2: the Deno version pin applies whenever the module is the legacy
  // @graphql-markdown/diff package — whether it was mapped implicitly (the
  // legacy string form) or configured explicitly in the object form. The
  // deprecation warning tells users to migrate to the object form, which
  // must not silently lose the pin. The pin itself is deprecated and will be
  // removed in a future version.
  const range =
    config.module === LEGACY_DIFF_MODULE
      ? OPTIONAL_DEPENDENCY_RANGES[LEGACY_DIFF_MODULE]
      : undefined;

  // Specifier is only known at runtime (user-configurable diff module).
  // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
  // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(config.module, range);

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
 * Logs a legacy diff module failure and falls back to regeneration.
 *
 * @param config - The diff method configuration.
 * @param error - The error raised by the diff computation.
 * @returns A check result flagging the schema as changed.
 * @internal
 */
const legacyFallback = (
  config: DiffMethodConfig,
  error: unknown,
): SchemaChangeCheck => {
  const message = error instanceof Error ? error.message : String(error);
  log(
    `The legacy diff module '${config.module}' failed to check the schema (${message}). The documentation is regenerated as if the schema had changed.`,
    LogLevel.warn,
  );
  return { changed: true };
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
 * loaded throws (there is no silent fallback), except for the legacy string
 * form of `diffMethod`: its implicitly mapped `@graphql-markdown/diff` module
 * is an optional package users may never have installed, and historically an
 * unloadable module meant "warn and regenerate" rather than a crash. That
 * fallback is preserved for the implicit mapping only — it covers both module
 * load failures and errors thrown by the diff computation itself; an
 * explicitly configured module keeps the throw behavior.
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
 * import { hasChanges } from "./diff.ts";
 * import { buildSchema } from "graphql";
 *
 * const schema = buildSchema(`
 *   type Query {
 *     hello: String
 *   }
 * `);
 *
 * const result = await hasChanges(schema, "/tmp", {
 *   module: "@graphql-markdown/diff",
 *   method: "SCHEMA-DIFF",
 * });
 * console.log(result.changed); // true or false
 * ```
 *
 * @throws Error when the configured module cannot be loaded or is invalid,
 *   except for the legacy string form whose implicit module is missing (see
 *   above).
 * @see {@link DiffMethodConfig} for the configuration shape
 * @see {@link DiffModule} for the contract implemented by diff modules
 * @category Schema
 */
export const hasChanges = async (
  schema: GraphQLSchema,
  tmpDir: string,
  config: DiffMethodConfig,
  options?: DiffOptions,
): Promise<SchemaChangeCheck> => {
  let mod: DiffModule;
  try {
    mod = await loadDiffModule(config, options);
  } catch (error: unknown) {
    // The legacy string form of `diffMethod` (e.g. "SCHEMA-DIFF") implicitly
    // maps to the optional @graphql-markdown/diff package, which many users
    // never installed. Historically an unloadable module meant "warn and
    // regenerate", not a crash: keep that contract for the implicit mapping
    // only. An explicitly configured module keeps the throw behavior, and so
    // does a module that loads but breaks the DiffModule contract.
    if (
      error instanceof DiffModuleLoadError &&
      isLegacyDiffMethodConfig(config)
    ) {
      log(
        `${error.message} The legacy string diffMethod "${config.method}" implicitly loads this optional package: install it, or set \`diffMethod\` to the object form, e.g. { module: "${config.module}", method: "${config.method}" }. The documentation is regenerated as if the schema had changed.`,
        LogLevel.warn,
      );
      return { changed: true };
    }
    throw error;
  }
  const mergedOptions = mergeOptions(config, options);

  // M2: for legacy-marked configs, errors from the diff computation itself
  // (not just module load failures) also fall back to warn-and-regenerate.
  // Explicit object-form configs keep the throw behavior.
  const isLegacy = isLegacyDiffMethodConfig(config);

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
    try {
      changes = await mod.getSchemaChanges(
        schema,
        tmpDir,
        config.method,
        mergedOptions,
      );
    } catch (error: unknown) {
      if (isLegacy) {
        return legacyFallback(config, error);
      }
      throw error;
    }
    if (changes !== undefined) {
      return { changed: changes.length > 0, changes, module: mod };
    }
  }

  let rawChanged: boolean;
  try {
    rawChanged = await mod.checkSchemaChanges(
      schema,
      tmpDir,
      config.method,
      mergedOptions,
    );
  } catch (error: unknown) {
    if (isLegacy) {
      return legacyFallback(config, error);
    }
    throw error;
  }

  // M6: fail toward regeneration, not staleness. A non-boolean return means
  // the module is broken; treating it as "changed" triggers a regeneration
  // rather than silently serving stale docs.
  const changed = normalizeChanged(rawChanged, config.module);

  return { changed, changes, module: mod };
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
export const updateSchemaReference = async (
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
    const message = error instanceof Error ? error.message : String(error);
    log(
      `Cannot update the schema reference in "${tmpDir}": ${message}`,
      LogLevel.warn,
    );
  }
};
