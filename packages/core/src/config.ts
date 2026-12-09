/**
 * Configuration management for GraphQL Markdown.
 *
 * This module handles all aspects of configuration including:
 * - Loading and merging configuration from multiple sources
 * - Validating configuration values
 * - Providing defaults for missing options
 * - Processing special configuration options (directives, deprecated items, etc)
 *
 * The configuration follows this precedence (highest to lowest):
 * 1. CLI arguments
 * 2. Config file options
 * 3. GraphQL Config options
 * 4. Default values
 *
 * @packageDocumentation
 */

import { join } from "node:path";

import { deepmerge } from "@fastify/deepmerge";

import type {
  CliOptions,
  ConfigDocOptions,
  ConfigOptions,
  ConfigPrintTypeOptions,
  DecoratorDefinition,
  DecoratorPosition,
  Decorators,
  DirectiveName,
  GroupByDirectiveOptions,
  Maybe,
  Options,
  Pointer,
  TypeDeprecatedOption,
  TypeDiffMethod,
  TypeHierarchyObjectType,
  TypeHierarchyType,
  TypeHierarchyValueType,
} from "@graphql-markdown/types";

import { getDefaultDiffDir } from "@graphql-markdown/utils";
import { RESERVED_SECTION_NAMES as PrinterReservedSectionNames } from "@graphql-markdown/printer-legacy";

import { loadConfiguration } from "./graphql-config.ts";
import { reportTelemetry, resolveTelemetryContext } from "./telemetry.ts";
import type { BuildConfigContext, TelemetryReport } from "./telemetry.ts";
import { PATTERNS, CONFIG_CONSTANTS } from "./const/patterns.ts";
import { OptionBuilder } from "./options/builder.ts";

/**
 * Type hierarchy options for organizing schema documentation.
 *
 * - API: Groups types by their role in the API (Query, Mutation, etc.)
 * - ENTITY: Groups types by their entity relationships
 * - FLAT: No grouping, all types in a flat structure
 *
 * @public
 * @example
 * ```typescript
 * const hierarchy = TypeHierarchy.API;
 * ```
 */
export enum TypeHierarchy {
  API = "api",
  ENTITY = "entity",
  FLAT = "flat",
}

/**
 * Diff methods used to determine how schema changes are processed.
 *
 * - NONE: No diffing is performed
 * - FORCE: Force regeneration of documentation regardless of schema changes
 *
 * @public
 * @example
 * ```typescript
 * const diffMethod = DiffMethod.FORCE;
 * ```
 */
export enum DiffMethod {
  NONE = "NONE",
  FORCE = "FORCE",
}

/**
 * Options for handling deprecated items in the schema.
 *
 * - DEFAULT: Show deprecated items normally
 * - GROUP: Group deprecated items separately
 * - SKIP: Exclude deprecated items from documentation
 *
 * @public
 * @example
 * ```typescript
 * const deprecatedHandling = DeprecatedOption.GROUP;
 * ```
 */
export enum DeprecatedOption {
  DEFAULT = "default",
  GROUP = "group",
  SKIP = "skip",
}

/**
 * Formats the values of an enum for use in error messages, e.g. `a, b or c`.
 *
 * @param values - The allowed enum values
 * @returns The values joined with commas, and the last one joined with `or`
 * @internal
 */
const formatEnumValues = (values: readonly string[]): string => {
  const last = values.at(-1);
  return `${values.slice(0, -1).join(", ")} or ${last}`;
};

/**
 * Documentation website URL for reference in error messages and help text.
 * @public
 */
export const DOCS_URL = "https://graphql-markdown.dev/docs" as const;

/**
 * Every supported top-level configuration key. Typed against `ConfigOptions`
 * so the compiler flags a key added to or removed from the interface.
 * @internal
 */
const CONFIG_OPTION_KEYS = {
  baseURL: true,
  decorators: true,
  diffMethod: true,
  docOptions: true,
  force: true,
  formatter: true,
  groupByDirective: true,
  homepage: true,
  id: true,
  linkRoot: true,
  loaders: true,
  metatags: true,
  onlyDocDirective: true,
  outputAdapter: true,
  pretty: true,
  printTypeOptions: true,
  rootPath: true,
  schema: true,
  skipDocDirective: true,
  telemetry: true,
  tmpDir: true,
} as const satisfies Record<keyof ConfigOptions, true>;

/**
 * Keys that `graphql-config` adds to every project extension object, on top of
 * the supported options.
 * @internal
 */
const GRAPHQL_CONFIG_PROJECT_KEYS = [
  "schema",
  "documents",
  "include",
  "exclude",
] as const;

/**
 * Levenshtein distance between two strings, compared case-insensitively.
 * @internal
 */
const editDistance = (a: string, b: string): number => {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  let previous = Array.from({ length: right.length + 1 }, (_, index) => {
    return index;
  });
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[right.length];
};

/** Keys this short are too easily confused to tolerate more than one typo. */
const SHORT_KEY_MAX_LENGTH = 4;

/**
 * Returns the supported setting closest to `key` when it looks like a typo,
 * i.e. within one edit for short names and two for longer ones.
 * @internal
 */
const suggestSetting = (
  key: string,
  supported: ReadonlySet<string>,
): string | undefined => {
  const maxDistance = key.length > SHORT_KEY_MAX_LENGTH ? 2 : 1;
  let best: string | undefined;
  let bestDistance = maxDistance + 1;
  for (const candidate of supported) {
    const distance = editDistance(key, candidate);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
};

/**
 * Throws when a configuration contains a top-level key that is not a supported setting.
 *
 * @param config - the merged configuration object to check.
 * @throws Error naming every unsupported setting, with a suggestion for likely typos, and the docs page listing supported ones.
 *
 * @example
 * ```typescript
 * assertSupportedOptions({ mdxParser: "./parser.js" });
 * // Error: Unsupported setting "mdxParser". See ...
 *
 * assertSupportedOptions({ foo: 1, mdxParser: "./parser.js" });
 * // Error: Unsupported settings "foo", "mdxParser". See ...
 *
 * assertSupportedOptions({ fromatter: "nuxt" });
 * // Error: Unsupported setting "fromatter" (did you mean "formatter"?). See ...
 * ```
 * @public
 */
export const assertSupportedOptions = (config: unknown): void => {
  const supported = new Set<string>([
    ...Object.keys(CONFIG_OPTION_KEYS),
    ...GRAPHQL_CONFIG_PROJECT_KEYS,
  ]);
  const unsupported = Object.keys(
    (config ?? {}) as Record<string, unknown>,
  ).filter((key) => {
    return !supported.has(key);
  });
  if (unsupported.length === 0) {
    return;
  }
  const label = unsupported.length === 1 ? "setting" : "settings";
  const names = unsupported
    .map((key) => {
      const suggestion = suggestSetting(key, supported);
      return suggestion === undefined
        ? `"${key}"`
        : `"${key}" (did you mean "${suggestion}"?)`;
    })
    .join(", ");
  throw new Error(
    `Unsupported ${label} ${names}. See ${DOCS_URL}/reference/settings for the list of supported settings.`,
  );
};

/**
 * Default package name used for temporary directory creation and identification.
 * @public
 */
export const PACKAGE_NAME = "@graphql-markdown/docusaurus" as const;
/**
 * Sentinel selecting the built-in (inlined) homepage template.
 * It is never a filesystem path and is never read from disk.
 * @public
 */
export const ASSET_HOMEPAGE_LOCATION: unique symbol = Symbol(
  "graphql-markdown.homepage.builtin",
);

/**
 * Default hierarchy configuration using the API hierarchy type.
 * @public
 */
export const DEFAULT_HIERARCHY: { api: Record<string, never> } = {
  [TypeHierarchy.API]: {},
};

/**
 * Default configuration options used when no user options are provided.
 * These values serve as fallbacks for any missing configuration.
 *
 * @public
 * @see {@link Options} for the complete configuration interface
 */
export const DEFAULT_OPTIONS: Readonly<
  Pick<
    ConfigOptions,
    "decorators" | "groupByDirective" | "loaders" | "outputAdapter"
  > &
    Required<
      Omit<
        ConfigOptions,
        | "decorators"
        | "formatter"
        | "groupByDirective"
        | "homepage"
        | "loaders"
        | "outputAdapter"
        | "printTypeOptions"
        | "telemetry"
        | "tmpDir"
      >
    >
> & {
  homepage: typeof ASSET_HOMEPAGE_LOCATION;
  printTypeOptions: Required<
    Omit<ConfigPrintTypeOptions, "exampleSection" | "hierarchy">
  > & {
    exampleSection: ConfigPrintTypeOptions["exampleSection"];
    hierarchy: Required<Pick<TypeHierarchyObjectType, TypeHierarchy.API>>;
  };
} = {
  id: "default" as const,
  baseURL: "schema" as const,
  decorators: undefined,
  diffMethod: DiffMethod.NONE,
  docOptions: {
    categorySort: undefined,
    frontMatter: {},
    index: false as const,
    sectionHeaderId: true as const,
  },
  force: false as const,
  groupByDirective: undefined,
  homepage: ASSET_HOMEPAGE_LOCATION,
  linkRoot: "/" as const,
  loaders: undefined,
  metatags: [] as Record<string, string>[],
  pretty: false as const,
  printTypeOptions: {
    deprecated: DeprecatedOption.DEFAULT,
    exampleSection: undefined,
    parentTypePrefix: true as const,
    typeBadges: true as const,
  } as Required<
    Omit<ConfigPrintTypeOptions, "exampleSection" | "hierarchy">
  > & {
    exampleSection: ConfigPrintTypeOptions["exampleSection"];
    hierarchy: Required<Pick<TypeHierarchyObjectType, TypeHierarchy.API>>;
  },
  rootPath: "./docs" as const,
  schema: "./schema.graphql",
  skipDocDirective: [] as DirectiveName[],
  onlyDocDirective: [] as DirectiveName[],
} as const;

/**
 * Retrieves a directive name from a string by parsing and validating the format.
 * Directive names should be prefixed with '\@' (e.g., '\@example').
 *
 * @param name - The directive name as a string, which should follow the format '\@directiveName'
 * @returns The validated directive name without the '\@' prefix
 * @throws Error if the directive name format is invalid
 * @example
 * ```typescript
 * const directive = getDocDirective("@example");
 * console.log(directive); // "example"
 *
 * // Invalid - will throw an error
 * getDocDirective("example"); // Error: Invalid "example"
 * ```
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getDocDirective = (name: Maybe<DirectiveName>): DirectiveName => {
  if (typeof name !== "string" || !PATTERNS.DIRECTIVE_NAME.test(name)) {
    throw new Error(`Invalid "${name}"`);
  }

  const {
    groups: { directive },
  } = PATTERNS.DIRECTIVE_NAME.exec(name) as RegExpExecArray & {
    groups: { directive: DirectiveName };
  };

  return directive;
};

/**
 * Retrieves the list of "only" directives from CLI and config options.
 * These directives specify which schema elements should be included in the documentation.
 *
 * @param cliOpts - CLI options containing "only" directives
 * @param configFileOpts - Config file options containing "onlyDocDirective"
 * @returns An array of validated "only" directives (without '\@' prefix)
 * @example
 * ```typescript
 * const cliOptions = { only: ["@example", "@internal"] };
 * const configOptions = { onlyDocDirective: ["@auth"] };
 *
 * const onlyDirectives = getOnlyDocDirectives(cliOptions, configOptions);
 * console.log(onlyDirectives); // ["example", "internal", "auth"]
 * ```
 * @see {@link getDocDirective} for directive name validation
 */
export const getOnlyDocDirectives = (
  cliOpts: Maybe<CliOptions>,
  configFileOpts: Maybe<Pick<ConfigOptions, "onlyDocDirective">>,
): DirectiveName[] => {
  const directiveList: DirectiveName[] = [].concat(
    (cliOpts?.only ?? []) as never[],
    (configFileOpts?.onlyDocDirective ?? []) as never[],
  );

  const onlyDirectives = directiveList.map((directiveName) => {
    return getDocDirective(directiveName);
  });

  return onlyDirectives;
};

/**
 * Retrieves the list of "skip" directives from CLI and config options.
 * These directives specify which schema elements should be excluded from the documentation.
 * Additionally, if deprecated handling is set to SKIP, adds the "deprecated" directive.
 *
 * @param cliOpts - CLI options containing "skip" directives
 * @param configFileOpts - Config file options containing "skipDocDirective" and potentially "printTypeOptions.deprecated"
 * @returns An array of validated "skip" directives (without '\@' prefix)
 * @example
 * ```typescript
 * const cliOptions = { skip: ["@internal"], deprecated: "skip" };
 * const configOptions = { skipDocDirective: ["@auth"] };
 *
 * const skipDirectives = getSkipDocDirectives(cliOptions, configOptions);
 * console.log(skipDirectives); // ["internal", "auth", "deprecated"]
 * ```
 * @see {@link getDocDirective} for directive name validation
 * @see {@link DeprecatedOption} for deprecated handling options
 */
export const getSkipDocDirectives = (
  cliOpts: Maybe<CliOptions>,
  configFileOpts: Maybe<
    Pick<ConfigOptions, "printTypeOptions" | "skipDocDirective">
  >,
): DirectiveName[] => {
  const directiveList: DirectiveName[] = [].concat(
    (cliOpts?.skip ?? []) as never[],
    (configFileOpts?.skipDocDirective ?? []) as never[],
  );

  const skipDirectives = directiveList.map((directiveName) => {
    return getDocDirective(directiveName);
  });

  if (
    (configFileOpts &&
      configFileOpts.printTypeOptions?.deprecated === DeprecatedOption.SKIP) ||
    cliOpts?.deprecated === DeprecatedOption.SKIP
  ) {
    skipDirectives.push("deprecated" as DirectiveName);
  }

  return skipDirectives;
};

/**
 * Combines and validates visibility directives (only and skip) from both CLI and config sources.
 * Ensures that no directive appears in both "only" and "skip" lists simultaneously.
 *
 * @param cliOpts - CLI options containing "only" and "skip" directives
 * @param configFileOpts - Config file options containing directive configurations
 * @returns An object with validated "onlyDocDirective" and "skipDocDirective" arrays
 * @throws Error if the same directive appears in both "only" and "skip" lists
 * @example
 * ```typescript
 * const cliOptions = { only: ["@example"], skip: ["@internal"] };
 * const configOptions = { onlyDocDirective: ["@auth"] };
 *
 * const visibilityDirectives = getVisibilityDirectives(cliOptions, configOptions);
 * console.log(visibilityDirectives);
 * // {
 * //   onlyDocDirective: ["example", "auth"],
 * //   skipDocDirective: ["internal"]
 * // }
 *
 * // Invalid - will throw an error
 * getVisibilityDirectives(
 *   { only: ["@example"], skip: ["@example"] },
 *   {}
 * ); // Error: The same directive cannot be declared in 'onlyDocDirective' and 'skipDocDirective'.
 * ```
 * @see {@link getOnlyDocDirectives} and {@link getSkipDocDirectives} for directive retrieval
 */
export const getVisibilityDirectives = (
  cliOpts: Maybe<CliOptions>,
  configFileOpts: Maybe<
    Pick<
      ConfigOptions,
      "onlyDocDirective" | "printTypeOptions" | "skipDocDirective"
    >
  >,
): { onlyDocDirective: DirectiveName[]; skipDocDirective: DirectiveName[] } => {
  const skipDocDirective = getSkipDocDirectives(cliOpts, configFileOpts);
  const onlyDocDirective = getOnlyDocDirectives(cliOpts, configFileOpts);

  if (
    onlyDocDirective.some((directiveName) => {
      return skipDocDirective.includes(directiveName);
    })
  ) {
    throw new Error(
      "The same directive cannot be declared in 'onlyDocDirective' and 'skipDocDirective'.",
    );
  }

  return { onlyDocDirective, skipDocDirective };
};

/**
 * Returns FORCE as the diff method.
 * This function is used when documentation should be forcefully regenerated.
 *
 * @returns The FORCE diff method
 * @example
 * ```typescript
 * const method = getForcedDiffMethod();
 * console.log(method); // "FORCE"
 * ```
 * @see {@link DiffMethod} for available diff methods
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getForcedDiffMethod = (): TypeDiffMethod => {
  return DiffMethod.FORCE;
};

const getNormalizedDiffMethod = (diff: TypeDiffMethod): TypeDiffMethod => {
  return diff.toLocaleUpperCase() as TypeDiffMethod;
};

// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getDiffMethod = (diff: TypeDiffMethod): TypeDiffMethod => {
  return getNormalizedDiffMethod(diff);
};

// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const parseDeprecatedDocOptions = (
  _cliOpts?: Maybe<CliOptions>,
  _configOptions?: Maybe<ConfigDocOptions>,
): Record<string, never> => {
  return {};
};

/**
 * Builds the document options by merging CLI options, config file options, and defaults.
 * Handles index generation flag and front matter configuration.
 *
 * @param cliOpts - CLI options for document generation
 * @param configOptions - Config file options for document generation
 * @returns The resolved document options with all required fields
 * @example
 * ```typescript
 * const cliOptions = { index: true };
 * const configOptions = { frontMatter: { sidebar_label: 'API' } };
 *
 * const docOptions = getDocOptions(cliOptions, configOptions);
 * console.log(docOptions);
 * // {
 * //   index: true,
 * //   frontMatter: { sidebar_label: 'API' }
 * // }
 * ```
 */
/**
 * Resolves a boolean option that defaults to `true` and can only be turned off,
 * either via a CLI negation flag (e.g. `--noParentType`) or an explicit `false`
 * in the config file.
 *
 * @param cliNegated - the CLI negation flag value (e.g. `cliOpts.noParentType`)
 * @param configValue - the corresponding config file option value
 * @param defaultValue - the value used when neither source turns the option off
 * @returns the resolved boolean value
 */
const resolveNegatableOption = (
  cliNegated: Maybe<boolean>,
  configValue: Maybe<boolean>,
  defaultValue: boolean,
): boolean => {
  if (cliNegated === true) {
    return false;
  }
  return typeof configValue === "boolean" ? configValue : defaultValue;
};

// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getDocOptions = (
  cliOpts?: Maybe<CliOptions>,
  configOptions?: Maybe<ConfigDocOptions>,
): Required<ConfigDocOptions> => {
  const deprecated = parseDeprecatedDocOptions(cliOpts, configOptions);
  const cliIndex =
    typeof cliOpts?.index === "boolean" ? cliOpts.index : undefined;
  const configIndex =
    typeof configOptions?.index === "boolean" ? configOptions.index : undefined;
  const index = cliIndex ?? configIndex ?? DEFAULT_OPTIONS.docOptions!.index;
  const sectionHeaderId = resolveNegatableOption(
    cliOpts?.noSectionId,
    configOptions?.sectionHeaderId,
    DEFAULT_OPTIONS.docOptions!.sectionHeaderId!,
  );
  return {
    categorySort: configOptions?.categorySort,
    frontMatter: {
      ...deprecated,
      ...configOptions?.frontMatter,
    },
    // the framework name and version are set by the framework plugin, and are
    // needed by the formatters to adjust their output to the target version
    generatorFrameworkName: configOptions?.generatorFrameworkName,
    generatorFrameworkVersion: configOptions?.generatorFrameworkVersion,
    index,
    sectionHeaderId,
  } as Required<ConfigDocOptions>;
};

/**
 * Resolves the type hierarchy configuration by merging CLI and config file options.
 * Validates that CLI and config don't specify conflicting hierarchy types.
 *
 * @param cliOption - The hierarchy option specified via CLI (string value)
 * @param configOption - The hierarchy option from the config file (string or object)
 * @returns The resolved type hierarchy object
 * @throws Error if CLI and config specify conflicting hierarchy types
 * @example
 * ```typescript
 * // Using hierarchy from CLI (string format)
 * const hierarchy1 = getTypeHierarchyOption("api", undefined);
 * console.log(hierarchy1); // { api: {} }
 *
 * // Using hierarchy from config (object format)
 * const hierarchy2 = getTypeHierarchyOption(undefined, { entity: { User: ["posts"] } });
 * console.log(hierarchy2); // { entity: { User: ["posts"] } }
 *
 * // Error case - conflicting hierarchies
 * getTypeHierarchyOption("api", { entity: {} });
 * // Error: Hierarchy option mismatch in CLI flag 'api' and config 'entity'
 *
 * // Error case - unknown hierarchy value
 * getTypeHierarchyOption("foo");
 * // Error: Invalid "hierarchy" value "foo": expected api, entity or flat.
 * ```
 * @throws Error if a non-empty string value is not a known hierarchy type (case-insensitive), or if CLI and config specify conflicting hierarchy types
 * @see {@link TypeHierarchy} for available hierarchy types
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getTypeHierarchyOption = (
  cliOption?: Maybe<TypeHierarchyValueType>,
  configOption?: Maybe<TypeHierarchyType>,
): Maybe<TypeHierarchyObjectType> => {
  const parseValue = (
    config?: Maybe<TypeHierarchyType>,
  ): Maybe<TypeHierarchyObjectType> => {
    if (typeof config === "string") {
      if (config.length === 0) {
        return undefined;
      }
      const allowed = Object.values(TypeHierarchy);
      const normalized = config.toLocaleLowerCase();
      const match = allowed.find((value: string): boolean => {
        return value === normalized;
      });
      if (!match) {
        throw new Error(
          `Invalid "hierarchy" value "${config}": expected ${formatEnumValues(allowed)}.`,
        );
      }
      return { [match]: {} };
    }
    return config;
  };

  const toStringHierarchy = (
    hierarchy: Maybe<TypeHierarchyObjectType>,
  ): Maybe<TypeHierarchyValueType> => {
    return hierarchy && (Object.keys(hierarchy)[0] as TypeHierarchyValueType);
  };

  const cliHierarchy = parseValue(cliOption);
  const configHierarchy = parseValue(configOption);

  if (cliHierarchy && configHierarchy) {
    const strCliHierarchy = toStringHierarchy(cliHierarchy);
    const strConfigHierarchy = toStringHierarchy(configHierarchy);
    if (strCliHierarchy !== strConfigHierarchy) {
      throw new Error(
        `Hierarchy option mismatch in CLI flag '${strCliHierarchy}' and config '${strConfigHierarchy}'`,
      );
    }
  }

  return cliHierarchy ?? configHierarchy ?? DEFAULT_HIERARCHY;
};

// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const parseDeprecatedPrintTypeOptions = (
  _cliOpts?: Maybe<CliOptions>,
  _configOptions?: Maybe<ConfigPrintTypeOptions>,
): Record<string, never> => {
  return {};
};

/**
 * Builds the print type options by merging CLI options, config file options, and defaults.
 * Handles various formatting options for type documentation.
 *
 * @param cliOpts - CLI options for print type configuration
 * @param configOptions - Config file options for print type configuration
 * @returns The resolved print type options with all required fields
 * @example
 * ```typescript
 * const cliOptions = { deprecated: "group" };
 * const configOptions = {
 *   exampleSection: { directive: "example" },
 *   hierarchy: "entity"
 * };
 *
 * const printOptions = getPrintTypeOptions(cliOptions, configOptions);
 * console.log(printOptions);
 * // {
 * //   deprecated: "group", // From CLI
 * //   exampleSection: { directive: "example" }, // From config
 * //   parentTypePrefix: true, // Default value
 * //   typeBadges: true, // Default value
 * //   hierarchy: { entity: {} } // Parsed from config
 * // }
 * ```
 * @see {@link DeprecatedOption} for deprecated handling options
 * @see {@link getTypeHierarchyOption} for hierarchy resolution
 */
/**
 * Section keys owned by the printer, which a custom section/decorator cannot
 * claim. Shares `@graphql-markdown/printer-legacy`'s `RESERVED_SECTION_NAMES`
 * — the single source of truth for the built-in names — plus `"__proto__"`,
 * reserved only here: a config file declaring it is almost certainly a
 * mistake, whereas the printer deliberately supports it as a section id when
 * built directly (not via a config file), guarded by `Object.create(null)`.
 *
 * @internal
 */
const RESERVED_SECTION_NAMES: readonly string[] = [
  ...PrinterReservedSectionNames,
  "__proto__",
] as const;

/**
 * Validates an optional callback-typed decorator field (`predicate`, `resolve`).
 *
 * @internal
 *
 * @throws TypeError if the field is set and is not a function.
 */
const validateDecoratorCallback = (
  id: string,
  field: "predicate" | "resolve",
  value: unknown,
): void => {
  if (value !== undefined && typeof value !== "function") {
    throw new TypeError(
      `Decorator '${id}' option '${field}' must be a function.`,
    );
  }
};

/**
 * Validates a decorator's optional `position`.
 *
 * An invalid `position` fails silently downstream — a typo'd slot name never
 * matches in `printSlotDecorators`, and an unknown anchor is absorbed by
 * `getDecoratorsOrder`'s "append when not found" fallback — so it is checked
 * here instead, where a mistake can be reported.
 *
 * @internal
 *
 * @throws TypeError if `position` is set and is not exactly one of
 * `after`/`before`/`into`, as a non-empty string.
 */
const validateDecoratorPosition = (
  id: string,
  position: Maybe<DecoratorPosition>,
): void => {
  if (position === undefined || position === null) {
    return;
  }

  const anchors = (["after", "before", "into"] as const).filter(
    (key): boolean => {
      return position[key] !== undefined;
    },
  );

  const value = anchors.length === 1 ? position[anchors[0]] : undefined;

  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(
      `Decorator '${id}' option 'position' must set exactly one of 'after', 'before', or 'into' to a non-empty string.`,
    );
  }
};

/**
 * Validates a single decorator declaration.
 *
 * A config file is untrusted runtime JavaScript, so every malformed field is
 * a configuration error to report, not a value to silently ignore or coerce.
 *
 * @internal
 *
 * @throws Error or TypeError if the decorator id or any of its fields is malformed.
 */
const validateDecoratorEntry = (
  id: string,
  decorator: Maybe<DecoratorDefinition>,
): void => {
  if (id.length === 0) {
    throw new TypeError(
      "Option 'decorators' requires a non-empty id for each decorator.",
    );
  }

  if (RESERVED_SECTION_NAMES.includes(id)) {
    throw new Error(`Decorator id '${id}' is reserved, please use another id.`);
  }

  // The `!decorator` half narrows `decorator` from `Maybe<DecoratorDefinition>`
  // for every check below, and also catches a non-object entry (`null`, or
  // `undefined` from a conditional spread).
  if (!decorator || typeof decorator.render !== "function") {
    throw new TypeError(`Decorator '${id}' requires a 'render' function.`);
  }

  validateDecoratorCallback(id, "predicate", decorator.predicate);
  validateDecoratorCallback(id, "resolve", decorator.resolve);
  validateDecoratorPosition(id, decorator.position);
};

/**
 * Validates the top-level `decorators` option.
 *
 * The option is keyed by a free-form id — it is not required to name a
 * schema directive — and every entry must declare a `render` callback. An
 * invalid entry is a configuration error rather than something to silently
 * drop, as it would otherwise produce a page missing a section without any
 * indication why.
 *
 * @param decorators - the `decorators` option declared in the config file.
 *
 * @returns the validated decorators, or `undefined` when none is declared.
 *
 * @throws Error if an entry is malformed or claims a built-in section name.
 *
 * @example
 * ```js
 * getDecoratorsOption({
 *   responses: {
 *     predicate: hasDirectiveNamed("httpResponse"),
 *     title: "Responses",
 *     position: { after: "metadata" },
 *     render: (values) => values.map((v) => `- \`${v.code}\` ${v.description}`).join("\n"),
 *   },
 * });
 * ```
 */
export const getDecoratorsOption = (
  decorators: Maybe<Decorators>,
): Maybe<Decorators> => {
  // Only an absent option selects the default: a configuration file is runtime
  // JavaScript, so a falsy non-object such as `false` or `""` is a mistake worth
  // reporting rather than a silent way to disable the decorators.
  if (decorators === null || decorators === undefined) {
    return DEFAULT_OPTIONS.decorators;
  }

  if (typeof decorators !== "object" || Array.isArray(decorators)) {
    throw new TypeError("Option 'decorators' must be a map of decorator ids.");
  }

  // `Object.entries` skips the `__proto__` key of an object literal, which never
  // becomes an own property, so a decorator cannot claim it here either.
  Object.entries(decorators).forEach(
    ([id, decorator]: [string, Maybe<DecoratorDefinition>]): void => {
      validateDecoratorEntry(id, decorator);
    },
  );

  return decorators;
};

/**
 * Resolves the deprecated handling option from CLI or config values (case-insensitive).
 *
 * @param cliOpts - The CLI options
 * @param configOptions - The print type options from the config file
 * @returns The resolved deprecated option, or the default when none is set or the value is empty
 * @throws Error if the value is not a known deprecated option (`default`, `group` or `skip`)
 */
const resolveDeprecatedOption = (
  cliOpts: Maybe<CliOptions>,
  configOptions: Maybe<ConfigPrintTypeOptions>,
): TypeDeprecatedOption => {
  const original = (cliOpts?.deprecated ??
    configOptions?.deprecated ??
    DEFAULT_OPTIONS.printTypeOptions.deprecated) as string;
  if (original === "") {
    return DEFAULT_OPTIONS.printTypeOptions.deprecated;
  }
  const allowed = Object.values(DeprecatedOption);
  const normalized = original.toLocaleLowerCase();
  if (!allowed.includes(normalized as DeprecatedOption)) {
    throw new Error(
      `Invalid "deprecated" value "${original}": expected ${formatEnumValues(allowed)}.`,
    );
  }
  return normalized as TypeDeprecatedOption;
};

const getPrintTypeOptions = (
  cliOpts: Maybe<CliOptions>,
  configOptions: Maybe<ConfigPrintTypeOptions>,
): Required<ConfigPrintTypeOptions> => {
  return {
    deprecated: resolveDeprecatedOption(cliOpts, configOptions),
    exampleSection:
      configOptions?.exampleSection ??
      DEFAULT_OPTIONS.printTypeOptions.exampleSection,
    parentTypePrefix: resolveNegatableOption(
      cliOpts?.noParentType,
      configOptions?.parentTypePrefix,
      DEFAULT_OPTIONS.printTypeOptions.parentTypePrefix,
    ),
    typeBadges: resolveNegatableOption(
      cliOpts?.noTypeBadges,
      configOptions?.typeBadges,
      DEFAULT_OPTIONS.printTypeOptions.typeBadges,
    ),
    hierarchy: getTypeHierarchyOption(
      cliOpts?.hierarchy,
      configOptions?.hierarchy,
    ),
  } as Required<ConfigPrintTypeOptions>;
};

/**
 * Parses and validates the groupByDirective option string format.
 * The format should be \@directive(field|=fallback) where:
 * - directive: Name of the directive to group by
 * - field: Name of the field in the directive to use for grouping
 * - fallback: (Optional) Fallback group name for items without the directive
 *
 * @param groupOptions - The group directive option as a string
 * @returns A parsed `GroupByDirectiveOptions` object or `undefined` if invalid
 * @throws Error if the groupByDirective format is invalid
 * @example
 * ```typescript
 * // Basic usage with directive and field
 * const groupBy1 = parseGroupByOption("@tag(name)");
 * console.log(groupBy1);
 * // { directive: "tag", field: "name", fallback: "Miscellaneous" }
 *
 * // With custom fallback group
 * const groupBy2 = parseGroupByOption("@category(name|=Other)");
 * console.log(groupBy2);
 * // { directive: "category", field: "name", fallback: "Other" }
 *
 * // Invalid format - will throw an error
 * parseGroupByOption("invalid-format");
 * // Error: Invalid "invalid-format"
 * ```
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const parseGroupByOption = (
  groupOptions: unknown,
): Maybe<GroupByDirectiveOptions> => {
  if (typeof groupOptions !== "string") {
    return undefined;
  }

  const parsedOptions = PATTERNS.GROUP_BY_DIRECTIVE.exec(groupOptions);

  if (parsedOptions === null) {
    throw new Error(`Invalid "${groupOptions}"`);
  }

  return {
    directive: parsedOptions[1],
    field: parsedOptions[2],
    fallback: parsedOptions[3] || CONFIG_CONSTANTS.DEFAULT_GROUP,
  } as GroupByDirectiveOptions;
};

// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const parseHomepageOption = (
  cliHomepage: Maybe<string | false>,
  configHomepage: Maybe<string | false>,
): Maybe<string | typeof ASSET_HOMEPAGE_LOCATION> => {
  if (typeof cliHomepage === "string") {
    return cliHomepage;
  }

  if (configHomepage === false) {
    return undefined;
  }

  if (typeof configHomepage === "string") {
    return configHomepage;
  }

  return ASSET_HOMEPAGE_LOCATION;
};

/**
 * Builds the complete configuration object by merging options from multiple sources
 * in order of precedence:
 * 1. CLI options (highest priority)
 * 2. Configuration file options
 * 3. GraphQL Config options
 * 4. Default options (lowest priority)
 *
 * @param configFileOpts - Options from the configuration file
 * @param cliOpts - Options from the command line interface
 * @param id - The configuration ID used when referencing multiple schemas
 * @param context - Internal context set by GraphQL-Markdown entry points (telemetry trigger)
 * @returns A promise resolving to the final merged configuration object
 * @example
 * ```typescript
 * // Basic usage with minimal options
 * const config = await buildConfig(
 *   { baseURL: "api" }, // Config file options
 *   { pretty: true }    // CLI options
 * );
 *
 * // With specific config ID
 * const config = await buildConfig(
 *   { schema: "./schemas/users.graphql" },
 *   { force: true },
 *   "users"
 * );
 *
 * // The resulting config will contain all required options
 * // with values from CLI taking precedence over config file,
 * // and defaults filling in any missing values
 * ```
 * @see {@link Options} for the complete configuration interface
 * @see {@link DEFAULT_OPTIONS} for default values
 */

/**
 * Run flags of the telemetry report: what triggered the run, and whether the
 * report is skipped (runs that only print the configuration).
 *
 * @param context - Context given to `buildConfig`.
 * @returns The `trigger` and `skip` fields of the telemetry report.
 */
const getTelemetryRunFlags = (
  context?: BuildConfigContext,
): Pick<TelemetryReport, "skip" | "trigger"> => {
  return { trigger: context?.trigger, skip: context?.skipTelemetry };
};

/**
 * Type definition for options built by buildConfig.
 * @internal
 */
interface BuildConfigOptions extends Record<string, unknown> {
  baseURL: string;
  force: boolean;
  linkRoot: string;
  prettify: boolean;
  rootPath: string;
  schemaLocation: Pointer;
  tmpDir?: string;
}

export const buildConfig = async (
  configFileOpts: Maybe<ConfigOptions>,
  cliOpts?: Maybe<CliOptions>,
  id: Maybe<string> = "default",
  context?: BuildConfigContext,
): Promise<Options> => {
  cliOpts ??= {};

  const graphqlConfig = await loadConfiguration(id);

  parseDeprecatedPrintTypeOptions(cliOpts, {
    ...(graphqlConfig as Maybe<ConfigOptions>)?.printTypeOptions,
    ...configFileOpts?.printTypeOptions,
  });

  // Precedence (lowest first): built-in defaults, entry-point defaults (for
  // example a framework package's formatter), GraphQL Config, config file.
  // An option set to `undefined` is ignored: it does not override a
  // lower-precedence value.
  const config = deepmerge({ all: true, onlyDefinedProperties: true })(
    DEFAULT_OPTIONS,
    context?.defaults ?? {},
    graphqlConfig ?? {},
    configFileOpts ?? {},
  ) as unknown as ConfigOptions;

  assertSupportedOptions(config);

  // deepmerge rebuilds objects as prototype-less plain copies, which strips the
  // methods off a class-based adapter. Take it from the raw sources instead, so
  // `new MyAdapter()` keeps working as well as an object literal.
  // Like the merge above, an `undefined` adapter counts as unset. `??` is not
  // used: it would also skip `null`, which a config file sets to disable an
  // adapter inherited from GraphQL Config.
  const outputAdapter =
    configFileOpts?.outputAdapter === undefined
      ? (graphqlConfig as Maybe<ConfigOptions>)?.outputAdapter
      : configFileOpts.outputAdapter;

  const { onlyDocDirective, skipDocDirective } = getVisibilityDirectives(
    cliOpts,
    config,
  );

  // Build options using consistent precedence: CLI > Config > Default
  // The precedence is enforced by the OptionBuilder's setIfProvided method
  // which only updates values if the source has higher precedence than the current source
  const {
    baseURL,
    force,
    linkRoot,
    prettify,
    rootPath,
    schemaLocation,
    tmpDir: customTmpDir,
  } = new OptionBuilder<BuildConfigOptions>()
    .addDefault(DEFAULT_OPTIONS.baseURL, "baseURL")
    .addFromConfig(config.baseURL, "baseURL")
    .addFromCli(cliOpts.base, "baseURL")
    .addDefault(DEFAULT_OPTIONS.force, "force")
    .addFromConfig(config.force, "force")
    .addFromCli(cliOpts.force, "force")
    .addDefault(DEFAULT_OPTIONS.linkRoot, "linkRoot")
    .addFromConfig(config.linkRoot, "linkRoot")
    .addFromCli(cliOpts.link, "linkRoot")
    .addDefault(DEFAULT_OPTIONS.pretty, "prettify")
    .addFromConfig(config.pretty, "prettify")
    .addFromCli(cliOpts.pretty, "prettify")
    .addDefault(DEFAULT_OPTIONS.rootPath, "rootPath")
    .addFromConfig(config.rootPath, "rootPath")
    .addFromCli(cliOpts.root, "rootPath")
    .addDefault(DEFAULT_OPTIONS.schema, "schemaLocation")
    .addFromConfig(config.schema, "schemaLocation")
    .addFromCli(cliOpts.schema, "schemaLocation")
    .addFromConfig(config.tmpDir, "tmpDir")
    .addFromCli(cliOpts.tmp, "tmpDir")
    .build() as BuildConfigOptions;

  const outputDir = join(rootPath, baseURL);
  // The default depends on the output folder, so it is resolved once that is known.
  const isDefaultTmpDir = customTmpDir === undefined;
  const tmpDir = customTmpDir ?? getDefaultDiffDir(outputDir);

  const printTypeOptions = getPrintTypeOptions(
    cliOpts,
    config.printTypeOptions,
  );

  const telemetryReport = {
    configFileOpts,
    extension: graphqlConfig as Maybe<ConfigOptions>,
    cliOpts,
    id,
    ...getTelemetryRunFlags(context),
  };
  // fire and forget: async, never throws nor rejects (see reportTelemetry)
  void reportTelemetry(telemetryReport);

  return {
    baseURL,
    decorators: getDecoratorsOption(config.decorators),
    diffMethod: force
      ? getForcedDiffMethod()
      : getDiffMethod(cliOpts.diff ?? config.diffMethod!),
    docOptions: getDocOptions(cliOpts, config.docOptions),
    force,
    groupByDirective:
      parseGroupByOption(cliOpts.groupByDirective) ??
      (typeof config.groupByDirective === "string"
        ? parseGroupByOption(config.groupByDirective)
        : config.groupByDirective),
    homepageLocation: parseHomepageOption(cliOpts.homepage, config.homepage),
    id: id ?? DEFAULT_OPTIONS.id,
    linkRoot,
    loaders: config.loaders,
    formatter: cliOpts.formatter ?? config.formatter,
    metatags: config.metatags ?? DEFAULT_OPTIONS.metatags,
    onlyDocDirective,
    outputAdapter,
    outputDir,
    prettify,
    printTypeOptions,
    schemaLocation,
    skipDocDirective,
    telemetryContext: resolveTelemetryContext(telemetryReport),
    tmpDir,
    isDefaultTmpDir,
  };
};
