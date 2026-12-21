/**
 * GraphQL Inspector based diff module for GraphQL-Markdown.
 * Wraps `@graphql-inspector/core`'s `diff()` with configurable rules and
 * implements the full pluggable diff module contract ({@link DiffModule}):
 * core detects the optional exports (`updateSchemaReference`,
 * `validateOptions`, `getSchemaChanges`, `compareSchemas`) at runtime.
 *
 * The schema reference storage (folder layout, atomic writes, folder safety
 * checks) is reused from `@graphql-markdown/diff`, so switching between the
 * two modules does not force a regeneration.
 *
 * @module \@graphql-markdown/diff-inspector
 */

import { join } from "node:path";

import { loadSchema } from "@graphql-tools/load";
import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import {
  diff,
  DiffRule,
  type Change,
  type Rule,
} from "@graphql-inspector/core";

import type {
  DiffOptions,
  GraphQLSchema,
  SchemaChange,
} from "@graphql-markdown/types";

import {
  ensureReferenceDir,
  mapChangeToSchemaChange,
  printSchemaReference,
  SCHEMA_REF,
  resetUnloadableReferenceWarnings,
  warnUnloadableReference,
} from "@graphql-markdown/diff";

import { fileExists, writeFileAtomically } from "@graphql-markdown/utils";

/**
 * Options for the `@graphql-markdown/diff-inspector` module.
 *
 * Core merges the user-declared `diffMethod.options` with its own diff
 * options ({@link DiffOptions}) before calling the module, so both are
 * present at runtime; only `rules` and `config` are set by the user.
 */
export interface DiffInspectorOptions extends DiffOptions {
  /** Inspector rule names to apply to the detected changes. */
  rules?: string[];
  /** Rule-specific configuration, passed to the Inspector rules. */
  config?: Record<string, unknown>;
}

/** The only comparison method this module supports. */
const SCHEMA_DIFF_METHOD = "SCHEMA-DIFF" as const;

/**
 * Rule names supported by this module, locked against the
 * `@graphql-inspector/core` v8 typings. `considerUsage` is intentionally
 * excluded: it needs an async callback, which a JSON configuration cannot
 * express.
 */
const SUPPORTED_RULES = [
  "ignoreDescriptionChanges",
  "safeUnreachable",
  "suppressRemovalOfDeprecatedField",
  "dangerousBreaking",
  "simplifyChanges",
  "ignoreDirectives",
] as const;

type SupportedRule = (typeof SUPPORTED_RULES)[number];

const isSupportedRule = (name: unknown): name is SupportedRule => {
  return (
    typeof name === "string" &&
    (SUPPORTED_RULES as readonly string[]).includes(name)
  );
};

/**
 * Maps a supported rule name to its Inspector rule implementation.
 *
 * `ignoreDirectives` is intentionally absent: the upstream rule
 * (`ignore-usage-directives.js` in `@graphql-inspector/core@8`) is broken —
 * it compares `change.type` (a string) against the `ChangeType` enum object,
 * which is always false, so it never filters anything. The rule is
 * implemented locally instead, as a post-processing step in
 * {@link diffWithRules} (see {@link filterIgnoredDirectiveChanges}).
 */
const INSPECTOR_RULES: Record<
  Exclude<SupportedRule, "ignoreDirectives">,
  Rule
> = {
  ignoreDescriptionChanges: DiffRule.ignoreDescriptionChanges,
  safeUnreachable: DiffRule.safeUnreachable,
  suppressRemovalOfDeprecatedField: DiffRule.suppressRemovalOfDeprecatedField,
  dangerousBreaking: DiffRule.dangerousBreaking,
  simplifyChanges: DiffRule.simplifyChanges,
};

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null && !Array.isArray(value);
};

/**
 * Reads the `ignoreDirectives` rule configuration: `config.directives` must
 * be a non-empty array of directive names.
 *
 * @param config - The module `config` option, as declared by the user
 * @returns The directive names, or `undefined` when the config is unusable
 */
const getConfiguredDirectives = (config: unknown): string[] | undefined => {
  if (!isRecord(config)) {
    return undefined;
  }
  const directives: unknown = config.directives;
  if (
    !Array.isArray(directives) ||
    directives.length === 0 ||
    !directives.every((directive) => {
      return typeof directive === "string";
    })
  ) {
    return undefined;
  }
  // Normalize: strip a leading "@" so "@tag" and "tag" are equivalent.
  return (directives as string[]).map((directive) => {
    return directive.startsWith("@") ? directive.slice(1) : directive;
  });
};

/**
 * Checks whether the `ignoreDirectives` rule configuration is usable:
 * `config.directives` must be a non-empty array of directive names.
 *
 * @param config - The module `config` option, as declared by the user
 * @returns `true` when `config.directives` is a non-empty string array
 */
const hasDirectivesConfig = (config: unknown): boolean => {
  return getConfiguredDirectives(config) !== undefined;
};

/**
 * Validates the module options, called by core before the first comparison.
 * Throws on an unsupported method, an unknown rule name, or a missing
 * required rule configuration.
 *
 * Implements the optional `validateOptions` export of the {@link DiffModule}
 * contract. The options come from the user configuration, so they are
 * narrowed from `unknown` rather than trusted.
 *
 * @param method - The method name from the diff method configuration
 * @param options - The user-declared module options
 * @throws Error when the method is not `SCHEMA-DIFF`, a rule is unknown, or
 *   the `ignoreDirectives` rule has no `config.directives`
 */
export const validateOptions = (
  method: string,
  options?: Record<string, unknown>,
): void => {
  if (method !== SCHEMA_DIFF_METHOD) {
    throw new Error(
      `"@graphql-markdown/diff-inspector" only supports the "${SCHEMA_DIFF_METHOD}" method, got "${method}".`,
    );
  }
  if (options === undefined) {
    return;
  }
  const rules: unknown = options.rules;
  const config: unknown = options.config;
  // Check "config must be an object" before the rules checks, so a non-object
  // config reports the right error even when "ignoreDirectives" is requested.
  if (config !== undefined && !isRecord(config)) {
    throw new Error(
      `"@graphql-markdown/diff-inspector" option "config" must be an object.`,
    );
  }
  if (rules !== undefined) {
    if (!Array.isArray(rules)) {
      throw new TypeError(
        `"@graphql-markdown/diff-inspector" option "rules" must be an array of rule names.`,
      );
    }
    for (const rule of rules) {
      if (!isSupportedRule(rule)) {
        throw new Error(
          `Unknown Inspector rule "${String(rule)}". Supported rules: ${SUPPORTED_RULES.join(", ")}.`,
        );
      }
    }
    if (rules.includes("ignoreDirectives") && !hasDirectivesConfig(config)) {
      throw new Error(
        `The "ignoreDirectives" rule requires "config.directives" to be a non-empty array of directive names.`,
      );
    }
  }
};

/** The configuration type expected by Inspector's `diff()`. */
type InspectorDiffConfig = Parameters<typeof diff>[3];

/**
 * Change type prefix Inspector uses for applied-directive (usage) changes,
 * e.g. `DIRECTIVE_USAGE_FIELD_DEFINITION_ADDED`. Changes to the directive
 * definitions themselves (`DIRECTIVE_*`) are not usage changes and are
 * never filtered, matching the intent of the upstream rule.
 */
const DIRECTIVE_USAGE_TYPE_PREFIX = "DIRECTIVE_USAGE_";

/**
 * Checks whether a directive-usage change references the given directive.
 *
 * Inspector's formats are inconsistent across change builders and versions:
 * the directive shows up as a `@name` path segment (anywhere in the path,
 * e.g. `Query.a.@tag` or `Query.@tag.name`), and the message quotes it
 * either as `'name'` ("Directive 'name' was added...") or as `'@name'`
 * ("Argument 'x' was added to '\@name'", "Directive '\@name' was added...").
 * Bare path segments are deliberately not matched: a type, field or
 * argument can share its name with a directive without referencing it.
 *
 * @param change - The Inspector change to inspect
 * @param directive - The directive name, without the leading `@`
 * @returns `true` when the change references the directive's usage
 */
const changeReferencesDirective = (
  change: Change,
  directive: string,
): boolean => {
  const atDirective = `@${directive}`;
  if ((change.path ?? "").split(".").includes(atDirective)) {
    return true;
  }
  const message = change.message;
  return (
    message.includes(`Directive '${directive}'`) ||
    message.includes(`Directive '${atDirective}'`) ||
    message.includes(`'${atDirective}'`)
  );
};

/**
 * Local implementation of the `ignoreDirectives` rule, applied as a
 * post-processing step on the changes returned by Inspector's `diff()`.
 *
 * The upstream rule is broken in `@graphql-inspector/core@8` (it compares
 * `change.type` against the `ChangeType` enum object, which is always
 * false), so it is never passed to Inspector; this filter replaces it.
 * Only directive *usage* changes (`DIRECTIVE_USAGE_*`) referencing one of
 * the configured `config.directives` are dropped.
 *
 * @param changes - The changes returned by Inspector's `diff()`
 * @param config - The module `config` option
 * @returns The changes, without the ignored directive-usage changes
 */
const filterIgnoredDirectiveChanges = (
  changes: Change[],
  config: Record<string, unknown> | undefined,
): Change[] => {
  const directives = getConfiguredDirectives(config);
  if (directives === undefined) {
    return changes;
  }
  return changes.filter((change) => {
    if (
      typeof change.type !== "string" ||
      !change.type.startsWith(DIRECTIVE_USAGE_TYPE_PREFIX)
    ) {
      return true;
    }
    return !directives.some((directive) => {
      return changeReferencesDirective(change, directive);
    });
  });
};

/**
 * Validates rule names and the `ignoreDirectives` config requirement at run
 * time, for callers that bypass `validateOptions`.
 *
 * @param ruleNames - The configured rule names
 * @param options - The module options
 * @throws Error on an unknown rule, or `ignoreDirectives` without directives
 */
const assertRulesUsable = (
  ruleNames: readonly string[],
  options?: DiffInspectorOptions,
): void => {
  // Runtime validation of rule names: `compareSchemas` and direct consumers
  // bypass `validateOptions`, and the cast in the `.map()` below disables type
  // checking, so an unknown rule would otherwise reach Inspector's `diff()`
  // as `undefined` and crash. Throw a clear error before calling `diff()`.
  for (const name of ruleNames) {
    if (!isSupportedRule(name)) {
      throw new Error(
        `Unknown Inspector rule "${String(name)}". Supported rules: ${SUPPORTED_RULES.join(", ")}.`,
      );
    }
  }
  // L12: enforce the same `ignoreDirectives` config requirement as
  // `validateOptions` here too: `compareSchemas` and direct consumers bypass
  // `validateOptions`, and without this check the local filter would
  // silently no-op on a missing `config.directives`.
  if (
    ruleNames.includes("ignoreDirectives") &&
    !hasDirectivesConfig(options?.config)
  ) {
    throw new Error(
      `The "ignoreDirectives" rule requires "config.directives" to be a non-empty array of directive names.`,
    );
  }
};

/**
 * Diffs two schemas with the configured rules applied.
 *
 * The supported rules are passed to Inspector's `diff()`, except
 * `ignoreDirectives`, which is broken upstream and replaced by the local
 * {@link filterIgnoredDirectiveChanges} post-processing step.
 *
 * @param oldSchema - The baseline GraphQL schema
 * @param newSchema - The GraphQL schema to compare against the baseline
 * @param options - The module options (`rules` and `config`)
 * @returns A promise resolving to the Inspector changes, after the rules ran
 */
const diffWithRules = async (
  oldSchema: GraphQLSchema,
  newSchema: GraphQLSchema,
  options?: DiffInspectorOptions,
): Promise<Change[]> => {
  const ruleNames = options?.rules ?? [];
  assertRulesUsable(ruleNames, options);
  const rules = ruleNames
    .filter((name) => {
      return name !== "ignoreDirectives";
    })
    .map((name) => {
      return INSPECTOR_RULES[
        name as Exclude<SupportedRule, "ignoreDirectives">
      ];
    });
  // Inspector's `diff()` types its `config` parameter after the
  // `considerUsage` rule only; the object is passed to every rule untouched,
  // so the wider record is safe here. The user-facing `config.directives`
  // key is read by the local `ignoreDirectives` implementation, not by
  // Inspector, and is passed through harmlessly.
  const changes = await diff(
    oldSchema,
    newSchema,
    rules,
    options?.config as InspectorDiffConfig,
  );
  if (ruleNames.includes("ignoreDirectives")) {
    return filterIgnoredDirectiveChanges(changes, options?.config);
  }
  return changes;
};

/**
 * Loads the stored schema reference and diffs it against the current schema,
 * with the configured rules applied.
 *
 * The reference files are shared with `@graphql-markdown/diff`, so a
 * reference written by either module can be unloadable (e.g. SDL with
 * applied directives but no directive definitions, printed from a
 * programmatic schema). A reference that fails to load fails open toward
 * regeneration — the schema is considered changed — instead of crashing
 * every subsequent run, same as `@graphql-markdown/diff`. Errors from the
 * diff computation itself (e.g. an Inspector crash or an unknown rule) are
 * not reference corruption and propagate to the caller.
 *
 * @param schema - The current GraphQL schema
 * @param dir - The folder holding the schema reference
 * @param options - The module options
 * @returns A promise resolving to the changes, or `undefined` when no
 *   reference exists yet (first run) or the reference cannot be loaded
 * @throws Error when the diff computation itself fails (not a reference
 *   load error)
 */
const loadReferenceChanges = async (
  schema: GraphQLSchema,
  dir: string,
  options?: DiffInspectorOptions,
): Promise<Change[] | undefined> => {
  const schemaRef = join(dir, SCHEMA_REF);
  if (!(await fileExists(schemaRef))) {
    return undefined;
  }
  let oldSchema: GraphQLSchema;
  try {
    oldSchema = await loadSchema(schemaRef, {
      loaders: [new GraphQLFileLoader()],
    });
  } catch (error: unknown) {
    // M6: reference load errors fail open toward regeneration, same as
    // @graphql-markdown/diff. Diff computation errors below are real bugs
    // (Inspector crashes, unknown rules) and must not be masked as reference
    // corruption — they propagate to the caller.
    warnUnloadableReference(schemaRef, error);
    return undefined;
  }
  return diffWithRules(oldSchema, schema, options);
};

/**
 * Checks if a schema has changed compared to the stored schema reference,
 * with the configured Inspector rules applied.
 *
 * Implements the required `checkSchemaChanges` export of the {@link DiffModule}
 * contract. Only the `SCHEMA-DIFF` method is supported; any other method
 * reports a change.
 *
 * @param schema - The current GraphQL schema
 * @param dir - Directory where the schema reference is saved
 * @param method - Comparison method, only `SCHEMA-DIFF` is supported
 * @param options - Module options (`rules`, `config`), plus `isDefaultTmpDir`
 *   which enables the folder safety checks
 * @returns A promise resolving to whether the schema has changed
 */
export const checkSchemaChanges = async (
  schema: GraphQLSchema,
  dir: string,
  method: string,
  options?: Record<string, unknown>,
): Promise<boolean> => {
  if (method !== SCHEMA_DIFF_METHOD) {
    return true;
  }
  const opts = options as DiffInspectorOptions | undefined;
  if ((await ensureReferenceDir(dir, opts?.isDefaultTmpDir)) !== "safe") {
    return true;
  }
  const changes = await loadReferenceChanges(schema, dir, opts);
  return changes === undefined || changes.length > 0;
};

/**
 * Refreshes the stored schema reference with the current schema. Meant to be
 * called after a successful generation, so that unchanged schemas are skipped
 * on later runs.
 *
 * Implements the optional `updateSchemaReference` export of the
 * {@link DiffModule} contract. The reference is written with the same layout
 * as `@graphql-markdown/diff`, so both modules share it.
 *
 * @param schema - The current GraphQL schema
 * @param dir - Directory where the schema reference is saved
 * @param method - Comparison method, only `SCHEMA-DIFF` is supported
 * @param options - Module options, `isDefaultTmpDir` enables the folder
 *   safety checks
 * @returns A promise resolving once the reference is written
 */
export const updateSchemaReference = async (
  schema: GraphQLSchema,
  dir: string,
  method: string,
  options?: Record<string, unknown>,
): Promise<void> => {
  if (method !== SCHEMA_DIFF_METHOD) {
    return;
  }
  const opts = options as DiffInspectorOptions | undefined;
  if ((await ensureReferenceDir(dir, opts?.isDefaultTmpDir)) === "unsafe") {
    return;
  }
  resetUnloadableReferenceWarnings(join(dir, SCHEMA_REF));
  await writeFileAtomically(
    join(dir, SCHEMA_REF),
    printSchemaReference(schema),
  );
};

/**
 * Returns the list of changes between the current schema and the stored
 * schema reference, in the structural {@link SchemaChange} format, with the
 * configured Inspector rules applied.
 *
 * Implements the optional `getSchemaChanges` export of the {@link DiffModule}
 * contract, used by core for the after-check diff hook.
 *
 * Returns `undefined` when no change list can be produced: the method is not
 * `SCHEMA-DIFF`, the reference folder failed the safety checks, no schema
 * reference exists yet (first run), or the stored reference could not be
 * loaded (logged, and the comparison fails open toward regeneration).
 *
 * @param schema - The current GraphQL schema
 * @param dir - Directory where the schema reference is saved
 * @param method - Comparison method, only `SCHEMA-DIFF` is supported
 * @param options - Module options (`rules`, `config`), plus `isDefaultTmpDir`
 *   which enables the folder safety checks
 * @returns A promise resolving to the list of changes, or `undefined` when
 *   there is no reference to diff against
 */
export const getSchemaChanges = async (
  schema: GraphQLSchema,
  dir: string,
  method: string,
  options?: Record<string, unknown>,
): Promise<SchemaChange[] | undefined> => {
  if (method !== SCHEMA_DIFF_METHOD) {
    return undefined;
  }
  const opts = options as DiffInspectorOptions | undefined;
  if ((await ensureReferenceDir(dir, opts?.isDefaultTmpDir)) !== "safe") {
    return undefined;
  }
  const changes = await loadReferenceChanges(schema, dir, opts);
  return changes?.map(mapChangeToSchemaChange);
};

/**
 * Compares two schemas directly and returns the differences in the structural
 * {@link SchemaChange} format, with the configured Inspector rules applied.
 *
 * Implements the optional `compareSchemas` export of the {@link DiffModule}
 * contract: unlike {@link getSchemaChanges}, it does not read any stored
 * reference, so callers (e.g. the changelog package) can diff arbitrary
 * schema pairs.
 *
 * @param oldSchema - The baseline GraphQL schema
 * @param newSchema - The GraphQL schema to compare against the baseline
 * @param options - Module options (`rules` and `config`)
 * @returns A promise resolving to the list of changes between the two schemas
 */
export const compareSchemas = async (
  oldSchema: GraphQLSchema,
  newSchema: GraphQLSchema,
  options?: Record<string, unknown>,
): Promise<SchemaChange[]> => {
  const opts = options as DiffInspectorOptions | undefined;
  const changes = await diffWithRules(oldSchema, newSchema, opts);
  return changes.map(mapChangeToSchemaChange);
};
