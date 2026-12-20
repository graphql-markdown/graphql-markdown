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
  ChangelogConfig,
  ConfigDocOptions,
  ConfigOptions,
  ConfigPrintTypeOptions,
  DecoratorDefinition,
  DecoratorPosition,
  Decorators,
  DirectiveName,
  DiffMethodConfig,
  GroupByDirectiveOptions,
  LoaderOption,
  Maybe,
  Options,
  Pointer,
  TypeDeprecatedOption,
  TypeDiffMethod,
  TypeHierarchyObjectType,
  TypeHierarchyType,
  TypeHierarchyValueType,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";
import { getDefaultDiffDir, hasStrippableChars } from "@graphql-markdown/utils";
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
  changelog: true,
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
 * Describes a malformed config value for an error message.
 *
 * @param value - The malformed value (any type: config files are untrusted).
 * @returns `"an array"` for arrays, else the stringified value.
 * @internal
 */
const describeInvalidValue = (value: unknown): string => {
  return Array.isArray(value) ? "an array" : String(value);
};

/**
 * Finds the unsupported keys of a config object and formats them for an error
 * message, appending a "did you mean" suggestion when a supported setting
 * looks like a typo.
 *
 * @param config - The config object to check.
 * @param supported - The supported setting names.
 * @returns The singular/plural `label` and the comma-separated `names`, or
 *   `undefined` when every key is supported.
 * @internal
 */
const describeUnsupportedSettings = (
  config: unknown,
  supported: Set<string>,
): { label: string; names: string } | undefined => {
  const unsupported = Object.keys(config as Record<string, unknown>).filter(
    (key) => {
      return !supported.has(key);
    },
  );
  if (unsupported.length === 0) {
    return undefined;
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
  return { label, names };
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
  const unsupported = describeUnsupportedSettings(config ?? {}, supported);
  if (unsupported === undefined) {
    return;
  }
  const { label, names } = unsupported;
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
        | "changelog"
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
  return diff.toUpperCase() as TypeDiffMethod;
};

/**
 * Diff module implicitly loaded by the legacy string form of `diffMethod`.
 * Kept for backward compatibility only: the string form is deprecated in
 * favour of the explicit {@link DiffMethodConfig} object form.
 * @internal
 */
const LEGACY_DIFF_MODULE = "@graphql-markdown/diff";

/**
 * Diff method configs produced by the legacy string form mapping, tracked by
 * identity. The string form implicitly loads {@link LEGACY_DIFF_MODULE}, an
 * optional package: users who never installed it must keep the historical
 * warn-and-regenerate behavior instead of a hard crash (see `hasChanges`),
 * while an explicitly configured module keeps the throw behavior. A WeakSet
 * leaves the config shape untouched, so the marker stays invisible to
 * serialization, fingerprints and equality checks.
 * @internal
 */
const legacyDiffMethodConfigs = new WeakSet<DiffMethodConfig>();

/**
 * Name of the non-enumerable backup marker property set on legacy diff
 * method configs (L11). The WeakSet marker is identity-based: a clone that
 * copies property descriptors drops it. The property backup survives such
 * clones while staying invisible to JSON serialization, spreads,
 * fingerprints and equality checks (non-enumerable).
 * @internal
 */
const LEGACY_DIFF_METHOD_MARKER = "legacy";

/**
 * Records a diff method config as produced by the legacy string form mapping.
 * @internal
 */
const markLegacyDiffMethodConfig = (
  config: DiffMethodConfig,
): DiffMethodConfig => {
  legacyDiffMethodConfigs.add(config);
  // L11: backup marker, checked by isLegacyDiffMethodConfig alongside the
  // WeakSet. Non-enumerable so the config shape is untouched for
  // serialization, fingerprints and equality checks.
  Object.defineProperty(config, LEGACY_DIFF_METHOD_MARKER, {
    value: true,
    enumerable: false,
    configurable: true,
    writable: false,
  });
  return config;
};

/**
 * Tells whether a diff method config was produced by the legacy string form
 * mapping of {@link getDiffMethod}, rather than explicitly configured in the
 * object form.
 *
 * @param config - The diff method config to check.
 * @returns `true` when the config comes from a legacy string `diffMethod`.
 * @internal
 */
export const isLegacyDiffMethodConfig = (config: DiffMethodConfig): boolean => {
  // L11: check both the WeakSet (identity) and the non-enumerable backup
  // property (survives descriptor-copying clones).
  return (
    legacyDiffMethodConfigs.has(config) ||
    (config as unknown as Record<string, unknown>)[
      LEGACY_DIFF_METHOD_MARKER
    ] === true
  );
};

/**
 * Normalized legacy method names for which {@link buildConfig} already
 * logged the deprecation warning in this process (L5). Watch mode rebuilds
 * the configuration on every run; without this dedup the warning would
 * repeat on every rerun. Direct calls to {@link getDiffMethod} always log.
 * @internal
 */
const legacyDiffWarningLogged = new Set<string>();

/**
 * Scoped suppression of the legacy deprecation warning (L5), set by
 * {@link getDiffMethodWithDedupedWarning} around a {@link getDiffMethod}
 * call whose warning was already logged by {@link buildConfig}. Config
 * building is sequential and the wrapped call is synchronous, so a simple
 * flag with try/finally is safe.
 * @internal
 */
let suppressLegacyDiffWarning = false;

/**
 * Matches a URL scheme prefix (`data:`, `http:`, `node:`, …). A scheme makes
 * `import()` execute inline code or fetch a remote module instead of
 * resolving a package or a local file, which a configuration file must never
 * be able to trigger.
 * @internal
 */
const MODULE_SPECIFIER_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/**
 * Returns the URL scheme of a module specifier, if any. A single letter is a
 * Windows drive letter, not a URL scheme.
 * @internal
 */
const moduleSchemeOf = (specifier: string): string | undefined => {
  const scheme = MODULE_SPECIFIER_SCHEME.exec(specifier)?.[1];
  return scheme !== undefined && scheme.length > 1 ? scheme : undefined;
};

const MODULE_SPECIFIER_HINT =
  'Use a bare package name or a path relative to the current working directory, starting with "./" or "../".';

/**
 * Rejects a module specifier that uses a URL scheme (`data:`, `http:`,
 * `https:`, `file:`, `node:`, …): a scheme would make `import()` execute
 * inline code or fetch a remote module.
 *
 * Also rejects specifiers containing characters the WHATWG URL parser removes
 * before scheme detection (leading/trailing C0 controls or space, embedded
 * tab/LF/CR): Node's `import()` normalizes them away, so they would bypass
 * the anchored scheme regex while still executing (e.g.
 * `" data:text/javascript,…"`).
 *
 * This is the check applied at the import sites, as defense in depth for
 * programmatic use that bypasses {@link buildConfig}: programmatic callers
 * are trusted code, but no caller should be able to smuggle inline or remote
 * code through a specifier. Absolute paths remain allowed here — they are a
 * supported programmatic pattern — and are rejected only at the config
 * parsing boundary, by {@link validateModuleSpecifier}.
 *
 * @param specifier - The module specifier to validate.
 * @param option - The configuration option the specifier comes from, used in
 *   the error message (e.g. `diffMethod.module`, `formatter`, `loaders`).
 * @throws Error when the specifier uses a URL scheme, or contains leading/
 *   trailing whitespace or control characters.
 */
export const validateModuleSpecifierScheme = (
  specifier: string,
  option: string,
): void => {
  // Guard first: characters the URL parser strips or removes would hide a
  // scheme from the anchored regex below while import() still executes it.
  if (hasStrippableChars(specifier)) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": leading or trailing whitespace, or control characters, are not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
  const scheme = moduleSchemeOf(specifier);
  if (scheme !== undefined) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": the "${scheme}:" URL scheme is not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
};

/**
 * Strict shape of a bare module specifier: an npm package name, optionally
 * scoped (`@scope/name`), followed by optional subpath segments. Names and
 * scopes start with an alphanumeric or `~`; subpath segments never start with
 * `.`, so `.` and `..` segments cannot appear, and `%` (percent-encoded
 * dots), `\` and empty segments are excluded.
 */
const BARE_MODULE_SPECIFIER =
  /^(?:@[a-z0-9~][a-z0-9._~-]*\/)?[a-z0-9~][a-z0-9._~-]*(?:\/[^./\\%][^/\\%]*)*$/i;

/** Matches a `..` path segment, or a percent-encoded dot, in a relative path. */
const MODULE_SPECIFIER_TRAVERSAL = /(?:^|\/)\.\.(?:\/|$)|%2e/i;

/**
 * Validates a user-configured module specifier at the config parsing
 * boundary, before it can reach `import()`.
 *
 * Only two forms are allowed: a bare package name matching
 * {@link BARE_MODULE_SPECIFIER} (e.g. `@graphql-markdown/diff`), and a path
 * relative to the current working directory starting with `./`. URL schemes
 * (`data:`, `http:`, `https:`, `file:`, `node:`, …), absolute paths and `..`
 * path traversal (also percent-encoded, or hidden behind a package name) are
 * rejected: a configuration file — which may be a plain data file such as
 * `.graphqlrc.yml` rather than code — must not be able to make `import()`
 * fetch a remote module, execute inline code, or load a file outside the
 * project and its installed packages. A `./x.js` path or an installed
 * package may still run repo-local code: that is the same trust level as the
 * repository itself, and is not blocked here.
 *
 * Trusted sources (CLI flags, JS config files) use the permissive
 * {@link validateModuleSpecifierScheme} instead.
 *
 * @param specifier - The module specifier to validate.
 * @param option - The configuration option the specifier comes from, used in
 *   the error message (e.g. `diffMethod.module`, `formatter`, `loaders`).
 * @throws Error when the specifier uses a URL scheme, an absolute path, `..`
 *   traversal, is not a valid package name, or contains leading/trailing
 *   whitespace or control characters.
 */
export const validateModuleSpecifier = (
  specifier: string,
  option: string,
): void => {
  validateModuleSpecifierScheme(specifier, option);
  // A single-letter scheme is a Windows drive letter; a leading slash is a
  // POSIX or UNC absolute path.
  if (
    MODULE_SPECIFIER_SCHEME.test(specifier) ||
    specifier.startsWith("/") ||
    specifier.startsWith("\\")
  ) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": absolute paths are not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
  const normalized = specifier.replaceAll("\\", "/");
  if (MODULE_SPECIFIER_TRAVERSAL.test(normalized)) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": ".." path traversal is not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
  // Check the raw specifier: `normalized` rewrites backslashes, so a `.\x.mjs`
  // would otherwise pass as `./x.mjs` while the raw value is what gets imported.
  if (
    specifier.includes("\\") ||
    (!normalized.startsWith("./") && !BARE_MODULE_SPECIFIER.test(specifier))
  ) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": expected a package name or a "./" relative path. ${MODULE_SPECIFIER_HINT}`,
    );
  }
};

/** Prefix of the option name reported for each loader entry. */
const LOADERS_OPTION_PREFIX = "loaders.";

/**
 * Validates every module specifier of a `loaders` option, whether declared as
 * a plain package name or as a `{ module, options }` object.
 *
 * A configuration file is untrusted runtime JavaScript: values the types
 * cannot express are left to the downstream loader resolution, which reports
 * them, and only string specifiers are validated here.
 *
 * @param loaders - The `loaders` option to validate.
 * @param validate - The specifier check to apply: {@link validateModuleSpecifier}
 *   at the config parsing boundary (the default), or
 *   {@link validateModuleSpecifierScheme} at an import site.
 * @throws Error when a loader specifier is rejected by `validate`.
 */
export const validateLoadersSpecifiers = (
  loaders: Maybe<LoaderOption>,
  validate: (
    specifier: string,
    option: string,
  ) => void = validateModuleSpecifier,
): void => {
  if (typeof loaders !== "object" || loaders === null) {
    return;
  }
  for (const [className, loader] of Object.entries(loaders)) {
    const option = `${LOADERS_OPTION_PREFIX}${className}`;
    // A configuration file is untrusted runtime JavaScript: guard against
    // values the types cannot express (null, numbers...).
    const candidate: unknown = loader;
    if (typeof candidate === "string") {
      validate(candidate, option);
    } else if (typeof candidate === "object" && candidate !== null) {
      const module = (candidate as { module?: unknown }).module;
      if (typeof module === "string") {
        validate(module, option);
      }
    }
  }
};

/**
 * Resolves the legacy string form of `diffMethod`.
 *
 * @param diff - The string diff method (case-insensitive).
 * @returns `NONE`/`FORCE` as-is, else a legacy-marked object form bound to
 *   the {@link LEGACY_DIFF_MODULE} module.
 */
const resolveStringDiffMethod = (
  diff: TypeDiffMethod,
): DiffMethodConfig | TypeDiffMethod => {
  const method = getNormalizedDiffMethod(diff);
  // "NONE" / "FORCE" (DiffMethod.NONE / DiffMethod.FORCE): core settings,
  // not diff module methods.
  if (method === "NONE" || method === "FORCE") {
    return method;
  }
  if (method === "SCHEMA-DIFF" || method === "SCHEMA-HASH") {
    // L5: buildConfig suppresses the warning on reruns (see
    // getDiffMethodWithDedupedWarning); direct calls always log.
    if (!suppressLegacyDiffWarning) {
      log(
        `The string diffMethod "${method}" implicitly loads the ${LEGACY_DIFF_MODULE} module. This is deprecated: set \`diffMethod\` to the object form, e.g. { module: "${LEGACY_DIFF_MODULE}", method: "${method}" }, or configure another diff module.`,
        LogLevel.warn,
      );
    }
  }
  return markLegacyDiffMethodConfig({ module: LEGACY_DIFF_MODULE, method });
};

/**
 * Asserts that `options` of the object form is a plain object when set.
 *
 * @param options - The `options` value of the object form.
 * @param option - The configuration option name used in error messages.
 * @throws TypeError if `options` is not a plain object.
 */
const assertDiffMethodOptions = (options: unknown, option: string): void => {
  // A configuration file is untrusted runtime JavaScript: `options` can be
  // null at runtime, which {@link DiffMethodConfig} cannot express.
  if (
    options !== undefined &&
    (typeof options !== "object" || options === null || Array.isArray(options))
  ) {
    throw new TypeError(
      `Option '${option}' requires 'options' to be a plain object, got ${describeInvalidValue(options)}.`,
    );
  }
};

/**
 * Rejects the `NONE`/`FORCE` core settings in the object form (M1),
 * case-insensitively. The method itself is passed through as-is:
 * case-sensitive custom diff modules must not be silently uppercased.
 *
 * @param method - The `method` value of the object form.
 * @param option - The configuration option name used in error messages.
 * @throws Error if `method` is `NONE` or `FORCE`.
 */
const assertNotCoreDiffMethod = (method: string, option: string): void => {
  const normalized = method.toUpperCase();
  if (normalized === "NONE") {
    // The string form hint only applies to `diffMethod`: the changelog's
    // `diff` accepts the object form only.
    throw new Error(
      `Diff method "NONE" cannot be used in the object form of '${option}': ${
        option === "diffMethod"
          ? 'use the string form "NONE" or omit the option.'
          : "omit the option or set a real diff module method."
      }`,
    );
  }
  if (normalized === "FORCE") {
    throw new Error(
      `Diff method "FORCE" cannot be used in the object form of '${option}': use the 'force' option instead.`,
    );
  }
};

/**
 * Resolves the configured diff method, accepting both the legacy string form
 * and the pluggable {@link DiffMethodConfig} object form.
 *
 * - String form: `NONE` and `FORCE` are returned as-is (normalized to upper
 *   case). Any other method name is mapped to the legacy
 *   `@graphql-markdown/diff` module, exactly like previous versions that
 *   defaulted to it; `SCHEMA-DIFF` and `SCHEMA-HASH` additionally log a
 *   deprecation warning with a migration hint.
 * - Object form: `{ module, method }` are validated and `options` are passed
 *   through untouched. `NONE` and `FORCE` are rejected: they are core
 *   settings, not diff module methods. The `module` specifier must be a bare
 *   package name or a path relative to the current working directory
 *   (`./` or `../`): URL schemes (`data:`, `http:`, `file:`, `node:`, …) and
 *   absolute paths are rejected, so a configuration file cannot make
 *   `import()` execute inline or remote code.
 *
 * @param diff - The diff method as a string or a {@link DiffMethodConfig}.
 * @param trusted - Whether the value comes from a trusted source (CLI flag,
 *   JS config file, entry-point defaults). Trusted sources allow absolute
 *   paths (only URL schemes are rejected); untrusted data config files
 *   (`.graphqlrc.yml`) reject absolute paths too. Defaults to `false` (strict).
 * @param option - The configuration option name used in error messages.
 *   Defaults to `"diffMethod"`; the changelog feature passes
 *   `"changelog.diff"` so validation errors name the right setting.
 * @returns The normalized string (`NONE`/`FORCE`) or the validated object form.
 * @throws TypeError if the object form misses `module` or `method`.
 * @throws Error if the object form uses `NONE` or `FORCE`, or a `module`
 *   specifier with a URL scheme or an absolute path (untrusted sources only).
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getDiffMethod = (
  diff: DiffMethodConfig | TypeDiffMethod,
  trusted: boolean = false,
  option: string = "diffMethod",
): DiffMethodConfig | TypeDiffMethod => {
  if (typeof diff === "string") {
    return resolveStringDiffMethod(diff);
  }

  // A configuration file is untrusted runtime JavaScript: guard against
  // values the types cannot express (null, arrays, numbers...).
  const candidate: unknown = diff;
  if (typeof candidate !== "object" || candidate === null) {
    throw new TypeError(`Invalid "${option}": ${String(candidate)}`);
  }

  const { module, method, options } = candidate as DiffMethodConfig;
  if (typeof module !== "string" || module.length === 0) {
    throw new TypeError(
      `Option '${option}' requires a non-empty 'module' string.`,
    );
  }
  // M5: trusted sources (CLI flags, JS config files) allow absolute paths;
  // untrusted data config files (.graphqlrc.yml) get the strict rejection.
  if (trusted) {
    validateModuleSpecifierScheme(module, `${option}.module`);
  } else {
    validateModuleSpecifier(module, `${option}.module`);
  }
  if (typeof method !== "string" || method.length === 0) {
    throw new TypeError(
      `Option '${option}' requires a non-empty 'method' string.`,
    );
  }
  assertDiffMethodOptions(options, option);
  assertNotCoreDiffMethod(method, option);

  return {
    module,
    method,
    ...(options === undefined ? {} : { options }),
  };
};

/**
 * Resolves the diff method like {@link getDiffMethod}, but logs the legacy
 * string form's deprecation warning only once per process and per method
 * (L5). Watch mode calls {@link buildConfig} on every run, and the warning
 * must not repeat on each rerun; direct {@link getDiffMethod} calls (unit
 * tests, programmatic use) keep logging on every call.
 *
 * @internal
 */
const getDiffMethodWithDedupedWarning = (
  diff: DiffMethodConfig | TypeDiffMethod,
  trusted: boolean = false,
): DiffMethodConfig | TypeDiffMethod => {
  if (typeof diff !== "string") {
    return getDiffMethod(diff, trusted);
  }
  const method = getNormalizedDiffMethod(diff);
  if (method !== "SCHEMA-DIFF" && method !== "SCHEMA-HASH") {
    return getDiffMethod(diff, trusted);
  }
  if (!legacyDiffWarningLogged.has(method)) {
    legacyDiffWarningLogged.add(method);
    return getDiffMethod(diff, trusted);
  }
  suppressLegacyDiffWarning = true;
  try {
    return getDiffMethod(diff, trusted);
  } finally {
    suppressLegacyDiffWarning = false;
  }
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
 * Every supported key of the `changelog` option object.
 * @internal
 */
const CHANGELOG_OPTION_KEYS = [
  "source",
  "since",
  "labels",
  "diff",
  "file",
] as const;

/**
 * Throws when the `changelog` option declares unknown keys.
 *
 * @param record - The `changelog` option as a plain record.
 * @throws Error listing the unsupported keys, with typo suggestions.
 * @internal
 */
const assertSupportedChangelogKeys = (
  record: Record<string, unknown>,
): void => {
  const supported = new Set<string>(CHANGELOG_OPTION_KEYS);
  const unsupported = describeUnsupportedSettings(record, supported);
  if (unsupported === undefined) {
    return;
  }
  const { label, names } = unsupported;
  throw new Error(
    `Unsupported ${label} ${names} in "changelog". Supported settings: ${CHANGELOG_OPTION_KEYS.map(
      (key) => {
        return `"${key}"`;
      },
    ).join(", ")}.`,
  );
};

/**
 * Reads an enumerated `changelog` field; the first choice is the default.
 *
 * @param record - The `changelog` option as a plain record.
 * @param key - The field name.
 * @param choices - The allowed values, default first.
 * @returns The validated value, or the default when unset.
 * @throws Error if the value is not one of the choices.
 * @internal
 */
const parseChangelogChoice = (
  record: Record<string, unknown>,
  key: "labels" | "source",
  choices: readonly [string, string],
): string => {
  const raw: unknown = record[key];
  // Only `undefined` means unset; `null` is a malformed value and must be
  // rejected, not silently coerced to the default.
  const value = raw === undefined ? choices[0] : raw;
  if (value !== choices[0] && value !== choices[1]) {
    throw new Error(
      `Invalid "changelog.${key}" ${JSON.stringify(raw)}: expected "${choices[0]}" or "${choices[1]}".`,
    );
  }
  return value;
};

/**
 * Reads an optional non-empty string `changelog` field.
 *
 * @param record - The `changelog` option as a plain record.
 * @param key - The field name.
 * @returns The string, or `undefined` when unset.
 * @throws TypeError if the value is set but not a non-empty string.
 * @internal
 */
const parseChangelogString = (
  record: Record<string, unknown>,
  key: "file" | "since",
): string | undefined => {
  const value: unknown = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(
      `Option 'changelog.${key}' requires a non-empty string.`,
    );
  }
  return value;
};

/**
 * Validates the optional `changelog.diff` object form.
 *
 * @param rawDiff - The `diff` value declared in the config.
 * @param trusted - Forwarded to {@link getDiffMethod}.
 * @returns The validated diff config, or `undefined` when unset.
 * @throws TypeError if the value is not a `{ module, method }` object.
 * @internal
 */
const parseChangelogDiff = (
  rawDiff: unknown,
  trusted: boolean,
): DiffMethodConfig | undefined => {
  if (rawDiff === undefined) {
    return undefined;
  }
  if (
    typeof rawDiff !== "object" ||
    rawDiff === null ||
    Array.isArray(rawDiff)
  ) {
    throw new TypeError(
      `Option 'changelog.diff' must be a { module, method } object, got ${describeInvalidValue(rawDiff)}.`,
    );
  }
  // Object input never resolves to the string form of getDiffMethod.
  return getDiffMethod(
    rawDiff as DiffMethodConfig,
    trusted,
    "changelog.diff",
  ) as DiffMethodConfig;
};

/**
 * Parses and validates the `changelog` option.
 *
 * - The option must be an object; unknown keys throw, with a suggestion for
 *   likely typos, like the top-level {@link assertSupportedOptions} check.
 * - `source` must be `"git"` or `"snapshot"` (default `"git"`).
 * - `labels` must be `"tags"` or `"dates"` (default `"tags"`).
 * - `since` and `file` must be non-empty strings when set.
 * - `diff` must be a valid {@link DiffMethodConfig} object form (the legacy
 *   string form is not accepted here); it is validated with the same rules
 *   as `diffMethod`, including the module specifier checks.
 *
 * A configuration file is untrusted runtime JavaScript, so every malformed
 * field is a configuration error to report, not a value to silently ignore
 * or coerce.
 *
 * @param changelog - The `changelog` option declared in the config file.
 * @param trusted - Whether the value comes from a trusted source (JS config
 *   file) rather than an untrusted data config file (`.graphqlrc.yml`);
 *   forwarded to {@link getDiffMethod} for the `diff` module specifier.
 * @returns The normalized changelog config with `source` and `labels`
 *   defaulted, or `undefined` when the option is not set.
 * @throws Error or TypeError if the option or any of its fields is malformed.
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getChangelogOption = (
  changelog: Maybe<ChangelogConfig>,
  trusted: boolean = false,
): Maybe<ChangelogConfig> => {
  // Only an absent option selects the default: a configuration file is runtime
  // JavaScript, so a falsy non-object such as `false` or `""` is a mistake worth
  // reporting rather than a silent way to disable the changelog.
  if (changelog === null || changelog === undefined) {
    return undefined;
  }

  if (typeof changelog !== "object" || Array.isArray(changelog)) {
    throw new TypeError("Option 'changelog' must be an object.");
  }

  const record = changelog as unknown as Record<string, unknown>;
  assertSupportedChangelogKeys(record);

  const source = parseChangelogChoice(record, "source", ["git", "snapshot"]);
  const labels = parseChangelogChoice(record, "labels", ["tags", "dates"]);
  const since = parseChangelogString(record, "since");
  const file = parseChangelogString(record, "file");
  const diff = parseChangelogDiff(record.diff, trusted);

  // `labels` only applies to the git source: leave it unset for a snapshot
  // source that did not ask for it, so the snapshot source's "ignored git-only
  // option" warning fires only for an explicit value, never for the default.
  const keepLabels = source === "git" || record.labels !== undefined;
  return {
    source: source as NonNullable<ChangelogConfig["source"]>,
    ...(keepLabels
      ? { labels: labels as NonNullable<ChangelogConfig["labels"]> }
      : {}),
    ...(since === undefined ? {} : { since }),
    ...(diff === undefined ? {} : { diff }),
    ...(file === undefined ? {} : { file }),
  };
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

/**
 * Tells whether a value comes from an untrusted source: only when the
 * highest-precedence source that provided it is the GraphQL Config data file.
 * CLI flags and JS config files are code, not data: they are trusted.
 *
 * M5: trusted sources (CLI flags, JS config files, entry-point defaults) only
 * get scheme validation (absolute paths allowed); untrusted data config files
 * (.graphqlrc.yml / graphql-config) get the strict absolute-path rejection.
 * Each import site still validates schemes as defense in depth for
 * programmatic use that bypasses buildConfig.
 *
 * @internal
 */
const isUntrustedSource = (
  cliValue: unknown,
  configFileValue: unknown,
  graphqlConfigValue: unknown,
): boolean => {
  return (
    cliValue === undefined &&
    configFileValue === undefined &&
    graphqlConfigValue !== undefined
  );
};

/**
 * Validates a string `formatter` specifier according to its source trust.
 *
 * @internal
 */
const validateFormatterSpecifier = (
  formatter: unknown,
  cliOpts: CliOptions,
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): void => {
  if (typeof formatter !== "string") {
    return;
  }
  if (
    isUntrustedSource(
      cliOpts.formatter,
      configFileOpts?.formatter,
      graphqlConfigOpts?.formatter,
    )
  ) {
    validateModuleSpecifier(formatter, "formatter");
  } else {
    validateModuleSpecifierScheme(formatter, "formatter");
  }
};

/**
 * Reads the entry of a `loaders` option for a key, ignoring inherited keys.
 *
 * @internal
 */
const getLoaderEntry = (loaders: unknown, key: string): unknown => {
  return typeof loaders === "object" &&
    loaders !== null &&
    Object.hasOwn(loaders, key)
    ? (loaders as Record<string, unknown>)[key]
    : undefined;
};

/**
 * Reads the specifier of a `loaders` entry (a string, or an object `module`).
 *
 * @internal
 */
const getLoaderSpecifier = (entry: unknown): unknown => {
  return typeof entry === "object" && entry !== null
    ? (entry as { module?: unknown }).module
    : entry;
};

/**
 * Validates every loader specifier. Trust is decided per loader key, from the
 * source of the effective specifier: it is trusted only when the trusted config
 * file itself provides it (a string, or an object with its own `module`). A
 * specifier that the merge took from the GraphQL Config data file, even under a
 * key the trusted file also defines (e.g. an object with only `options`), is
 * untrusted.
 *
 * @internal
 */
const validateConfigLoaders = (
  loaders: ConfigOptions["loaders"],
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): void => {
  validateLoadersSpecifiers(loaders, (specifier, option) => {
    const key = option.slice(LOADERS_OPTION_PREFIX.length);
    const fromDataFile =
      getLoaderEntry(graphqlConfigOpts?.loaders, key) !== undefined;
    const trustedSpecifier = getLoaderSpecifier(
      getLoaderEntry(configFileOpts?.loaders, key),
    );
    const untrusted = fromDataFile && trustedSpecifier !== specifier;
    (untrusted ? validateModuleSpecifier : validateModuleSpecifierScheme)(
      specifier,
      option,
    );
  });
};

/**
 * Takes the output adapter from the raw sources: deepmerge strips the methods
 * off a class-based adapter. An `undefined` adapter counts as unset; `??` is
 * not used as it would also skip `null`, which a config file sets to disable
 * an adapter inherited from GraphQL Config.
 *
 * @internal
 */
const resolveOutputAdapter = (
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfig: unknown,
): ConfigOptions["outputAdapter"] => {
  return configFileOpts?.outputAdapter === undefined
    ? (graphqlConfig as Maybe<ConfigOptions>)?.outputAdapter
    : configFileOpts.outputAdapter;
};

/**
 * Reads the `module` specifier of a `diffMethod` option, if it is an object.
 *
 * @internal
 */
const getDiffModuleSpecifier = (diffMethod: unknown): unknown => {
  return typeof diffMethod === "object" && diffMethod !== null
    ? (diffMethod as { module?: unknown }).module
    : undefined;
};

/**
 * Tells whether the effective `diffMethod` comes from untrusted data. Trust is
 * decided from the source of the effective `module`: it is trusted only when
 * the CLI or the trusted config file itself provides that exact specifier. A
 * `module` supplied by the GraphQL Config data file, even merged under a
 * trusted object that has no `module` (e.g. only `options`), is untrusted.
 *
 * @internal
 */
const isUntrustedDiffMethod = (
  cliOpts: CliOptions,
  config: ConfigOptions,
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): boolean => {
  if (
    cliOpts.diff !== undefined ||
    graphqlConfigOpts?.diffMethod === undefined
  ) {
    return false;
  }
  return (
    getDiffModuleSpecifier(config.diffMethod) !==
    getDiffModuleSpecifier(configFileOpts?.diffMethod)
  );
};

/**
 * Tells whether the effective `changelog` option carries untrusted data. The
 * options are deep-merged across sources, so trust is decided per
 * security-sensitive field (`file`, `diff.module`), like
 * {@link isUntrustedDiffMethod}: a value is trusted only when the trusted
 * config file itself provides that exact value. A field supplied by the
 * GraphQL Config data file, even merged under a trusted object that lacks it,
 * is untrusted.
 *
 * @internal
 */
const isUntrustedChangelog = (
  config: ConfigOptions,
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): boolean => {
  if (graphqlConfigOpts?.changelog === undefined) {
    return false;
  }
  const effective = config.changelog;
  const trusted = configFileOpts?.changelog;
  return (
    effective?.file !== trusted?.file ||
    getDiffModuleSpecifier(effective?.diff) !==
      getDiffModuleSpecifier(trusted?.diff)
  );
};

/**
 * Resolves the diff method option: forced, or CLI over config.
 *
 * @internal
 */
const resolveDiffMethodOption = (
  force: boolean,
  cliOpts: CliOptions,
  config: ConfigOptions,
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): DiffMethodConfig | TypeDiffMethod => {
  if (force) {
    return getForcedDiffMethod();
  }
  return getDiffMethodWithDedupedWarning(
    cliOpts.diff ?? config.diffMethod!,
    // M5: trusted unless the effective module comes from the GraphQL Config
    // data file (.graphqlrc.yml).
    !isUntrustedDiffMethod(cliOpts, config, configFileOpts, graphqlConfigOpts),
  );
};

/**
 * Resolves `groupByDirective`: CLI over config (string or parsed object).
 *
 * @internal
 */
const resolveGroupByDirective = (
  cliOpts: CliOptions,
  config: ConfigOptions,
): Options["groupByDirective"] => {
  return (
    parseGroupByOption(cliOpts.groupByDirective) ??
    (typeof config.groupByDirective === "string"
      ? parseGroupByOption(config.groupByDirective)
      : config.groupByDirective)
  );
};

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
  const outputAdapter = resolveOutputAdapter(configFileOpts, graphqlConfig);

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

  const graphqlConfigOpts = graphqlConfig as Maybe<ConfigOptions>;

  const formatter = cliOpts.formatter ?? config.formatter;
  validateFormatterSpecifier(
    formatter,
    cliOpts,
    configFileOpts,
    graphqlConfigOpts,
  );
  validateConfigLoaders(config.loaders, configFileOpts, graphqlConfigOpts);

  // Same trusted/untrusted distinction as diffMethod (there is no CLI flag for
  // changelog). Carried on the built options (`changelogTrusted`) so the
  // changelog page generation and `changelog update` can forward it as
  // `runtime.trusted`: an untrusted `changelog.file` must stay inside the
  // project directory, a trusted one (JS config file) may point anywhere.
  const changelogTrusted = !isUntrustedChangelog(
    config,
    configFileOpts,
    graphqlConfigOpts,
  );
  const changelog = getChangelogOption(config.changelog, changelogTrusted);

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
    // Omitted entirely when unset (not `undefined`): consumers fingerprint and
    // compare the built options, and an explicit undefined key would change
    // their shape.
    ...(changelog === undefined ? {} : { changelog, changelogTrusted }),
    decorators: getDecoratorsOption(config.decorators),
    diffMethod: resolveDiffMethodOption(
      force,
      cliOpts,
      config,
      configFileOpts,
      graphqlConfigOpts,
    ),
    docOptions: getDocOptions(cliOpts, config.docOptions),
    force,
    groupByDirective: resolveGroupByDirective(cliOpts, config),
    homepageLocation: parseHomepageOption(cliOpts.homepage, config.homepage),
    id: id ?? DEFAULT_OPTIONS.id,
    linkRoot,
    loaders: config.loaders,
    formatter,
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
