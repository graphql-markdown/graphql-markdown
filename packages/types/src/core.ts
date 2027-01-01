import type { UnnormalizedTypeDefPointer } from "@graphql-tools/load";
import type { BaseLoaderOptions } from "@graphql-tools/utils";

import type {
  DirectiveName,
  GraphQLDirective,
  GraphQLSchema,
  SchemaEntity,
} from "./graphql.ts";

import type { Maybe, MDXString, OutputAdapter } from "./utils.ts";
import type { TelemetryTrigger } from "./telemetry.ts";
import type { ChangelogConfig } from "./changelog.ts";
import type { DiffMethodConfig } from "./diff.ts";
import type {
  AdmonitionType,
  Badge,
  PrintTypeOptions,
  TypeLink,
} from "./printer.ts";
import type {
  AfterRenderTypeEntitiesHook,
  BeforeComposePageTypeHook,
  DiffCheckHook,
  GenerateIndexMetafileHook,
  PrintCodeHook,
  PrintTypeHook,
  RenderFilesHook,
  RenderHomepageHook,
  RenderRootTypesHook,
  RenderTypeEntitiesHook,
  SchemaLoadHook,
} from "./event.ts";

/**
 * Core type definitions for configuration and document generation.
 * Contains types for configuring documentation generation, rendering, and formatting.
 *
 * @packageDocumentation
 */

/**
 * Front matter options for documentation pages.
 * Can be a record of key-value pairs or false to disable front matter.
 */
export type FrontMatterOptions = Record<string, unknown> | false;

/**
 * Function type for generating index metafiles.
 * Creates index files for documentation categories.
 *
 * @param dirPath - Directory path where the index should be created
 * @param category - Name of the category
 * @param options - Optional configuration for index generation
 */
export type GenerateIndexMetafileType = (
  dirPath: string,
  category: string,
  options?: Record<string, unknown>,
) => Promise<void> | void;

/**
 * Context handed to a {@link TransformRenderedPageHook}.
 */
export interface TransformRenderedPageContext {
  /** Absolute path the page will be written to */
  filePath: string;
  /** Root output directory of the generated documentation */
  outputDir: string;
  /** Base URL of the generated documentation */
  baseURL: string;
  /** Root for documentation links, when configured */
  linkRoot?: string;
  /** Slugs of the pages rendered so far */
  knownDocPaths?: ReadonlySet<string>;
}

/**
 * Rewrites a rendered type page in memory.
 *
 * Runs on each type page after prettifying and before the single write; return
 * the final content.
 */
export type TransformRenderedPageHook = (
  content: string,
  context: TransformRenderedPageContext,
) => string;

/**
 * Options for collapsible sections in documentation.
 * Controls the open/close states of collapsible content.
 */
export interface CollapsibleOption {
  /** Text shown when section is open */
  dataOpen: string;
  /** Text shown when section is closed */
  dataClose: string;
}

/**
 * MDX rendering support configuration.
 * Defines functions for formatting different MDX components.
 */
export interface MDXSupportType {
  generateIndexMetafile: GenerateIndexMetafileType;
  formatMDXAdmonition: (
    { text, title, type, icon }: AdmonitionType,
    meta: Maybe<MetaInfo>,
  ) => MDXString;
  formatMDXBadge: ({ text, classname }: Badge) => MDXString;
  formatMDXBullet: (text?: string) => MDXString;
  formatMDXDetails: (option: CollapsibleOption) => MDXString;
  formatMDXLink: (link: TypeLink) => TypeLink;
  formatMDXNameEntity: (name: string, parentType?: Maybe<string>) => MDXString;
  formatMDXSpecifiedByLink: (url: string) => MDXString;
  formatMDXFrontmatter: (
    props: Maybe<FrontMatterOptions>,
    formatted: Maybe<string[]>,
    context?: { entity?: Maybe<SchemaEntity> },
  ) => MDXString;
  mdxDeclaration: string;
  // Event hooks, see EVENT_CALLBACK_MAP in @graphql-markdown/core
  beforeLoadSchemaHook?: SchemaLoadHook;
  afterLoadSchemaHook?: SchemaLoadHook;
  beforeCheckDiffHook?: DiffCheckHook;
  afterCheckDiffHook?: DiffCheckHook;
  beforeRenderRootTypesHook?: RenderRootTypesHook;
  afterRenderRootTypesHook?: RenderRootTypesHook;
  beforeRenderHomepageHook?: RenderHomepageHook;
  afterRenderHomepageHook?: RenderHomepageHook;
  beforeRenderTypeEntitiesHook?: RenderTypeEntitiesHook;
  afterRenderTypeEntitiesHook?: AfterRenderTypeEntitiesHook;
  beforeGenerateIndexMetafileHook?: GenerateIndexMetafileHook;
  afterGenerateIndexMetafileHook?: GenerateIndexMetafileHook;
  afterRenderFilesHook?: RenderFilesHook;
  /**
   * Runs on each type page after prettifying and before the single write;
   * return the final content.
   */
  transformRenderedPage?: TransformRenderedPageHook;
  beforePrintCodeHook?: PrintCodeHook;
  afterPrintCodeHook?: PrintCodeHook;
  beforePrintTypeHook?: PrintTypeHook;
  afterPrintTypeHook?: PrintTypeHook;
  beforeComposePageTypeHook?: BeforeComposePageTypeHook;
}

/**
 * Configuration for grouping API documentation sections.
 * Allows customizing folder names for operations and types.
 */
export interface ApiGroupOverrideType {
  /** Custom folder name for operations (queries/mutations) */
  operations?: string;
  /** Custom folder name for type definitions */
  types?: string;
}

/**
 * Category sorting function type.
 * A compare function similar to Array.sort() that takes two category names
 * and returns a number indicating their relative order.
 */
export type CategorySortFn = (a: string, b: string) => number;

/**
 * Core documentation generation configuration.
 * Controls front matter, indexing and framework metadata.
 */
export interface ConfigDocOptions {
  /** Front matter configuration or false to disable */
  frontMatter?: Maybe<FrontMatterOptions>;
  /** Whether to generate index files */
  index?: boolean;
  /** Name of the documentation generator framework */
  generatorFrameworkName?: Maybe<string>;
  /** Version of the documentation generator framework */
  generatorFrameworkVersion?: Maybe<string>;
  /**
   * Category sorting: "natural" for alphabetical or custom compare function.
   * When enabled, folder names are automatically prefixed with order numbers (e.g., 01-objects, 02-queries).
   */
  categorySort?: CategorySortFn | "natural";
  /**
   * Whether to use section header IDs for generating permalinks using format \{#id\}.
   * If true, links will be generated with IDs that can be used as anchors in the documentation.
   * This is useful for enabling direct linking to specific sections of the documentation.
   * If false, field and argument names are printed without a link, since their
   * headings have no known anchor.
   */
  sectionHeaderId?: boolean;
}

/**
 * Valid hierarchy values for organizing documentation.
 * Can be "api" for API-based, "entity" for entity-based, or "flat" for no hierarchy.
 */
export type TypeHierarchyValueType = "api" | "entity" | "flat";

/**
 * Custom options for each hierarchy type.
 * Allows configuring how each hierarchy organizes types.
 */
export type TypeHierarchyTypeOptions = Record<string, unknown>;

/**
 * Complete hierarchy configuration object.
 * Maps hierarchy types to their options.
 */
export type TypeHierarchyObjectType = Partial<
  Record<TypeHierarchyValueType, TypeHierarchyTypeOptions>
>;

export type TypeHierarchyType =
  TypeHierarchyObjectType | TypeHierarchyValueType;

export type RendererDocOptions = ConfigDocOptions & {
  /** How to handle deprecated items */
  deprecated?: Maybe<TypeDeprecatedOption>;
} & {
  /** Whether to force generation */
  force?: boolean;
  /** Type hierarchy configuration */
  hierarchy?: Maybe<TypeHierarchyObjectType>;
};

/** Flag for API group setting */
export type UseApiGroupOptionType = ApiGroupOverrideType | boolean;

/**
 * Options for handling deprecated schema items.
 * Controls how deprecated items are displayed in docs.
 */
export type TypeDeprecatedOption = "default" | "group" | "skip";

/**
 * Function for parsing directive examples.
 * Processes example values from directives.
 */
export type DirectiveExampleParserFunction = (
  value?: unknown,
  type?: unknown,
) => unknown;

/**
 * Configuration for directive examples.
 * Specifies how directive examples should be rendered.
 */
export interface TypeDirectiveExample {
  /** The directive being exemplified */
  directive: GraphQLDirective;
  /** Field the example applies to */
  field: string;
  /** Optional custom parser for the example */
  parser?: DirectiveExampleParserFunction;
}

/**
 * Example section configuration options.
 * Controls how directive examples are displayed in documentation.
 */
export type TypeExampleSectionOption = Partial<
  Omit<TypeDirectiveExample, "directive"> & { directive: string }
>;

/**
 * Predicate selecting which nodes a decorator applies to.
 *
 * A decorator is triggered by an arbitrary condition over the node being
 * printed: a directive, an entity kind, a name pattern, or any combination
 * thereof. See `@graphql-markdown/graphql`'s predicate helpers
 * (`hasDirectiveNamed`, `isEntity`, `and`, `or`, `not`) for the common
 * building blocks.
 *
 * @param type - the GraphQL node being printed (a type, field, or argument).
 * @param options - the print options in effect for the node being rendered.
 *
 * @returns `true` if the decorator applies to this node.
 */
export type DecoratorPredicate = (
  type: unknown,
  options: PrintTypeOptions,
) => boolean;

/**
 * Resolves the values a decorator renders.
 *
 * Defaults to reading every occurrence of the decorator's directive off the
 * node, in schema declaration order (see `directiveOccurrences` in
 * `@graphql-markdown/graphql`). Provide a custom resolver when the values do
 * not come from a directive at all.
 *
 * @param type - the GraphQL node being printed.
 * @param options - the print options in effect for the node being rendered.
 *
 * @returns one record per value to render, or a nullish/empty value to skip.
 */
export type DecoratorResolver = (
  type: unknown,
  options: PrintTypeOptions,
) => Maybe<Record<string, unknown>[]>;

/**
 * Context passed to a decorator's `render` callback, in addition to the
 * resolved values and the print options.
 */
export interface DecoratorContext {
  /** The decorator id (the key under which it is declared in `decorators`). */
  id: string;
  /** The GraphQL node being printed (a type, field, or argument). */
  type: unknown;
  /** The schema entity kind of the node being printed, when resolvable. */
  entity?: Maybe<SchemaEntity>;
}

/**
 * Renders a decorator's resolved values into Markdown/MDX content.
 *
 * Returning a nullish or blank value skips the decorator. A decorator declared
 * without a `title` renders bare content: appended to the type's description,
 * or dropped into the metadata line, depending on its `position`.
 *
 * A directive-driven decorator's own definition is not resolved for you —
 * look it up with `@graphql-markdown/graphql`'s `getDirectiveFromSchema`
 * (given `options`) when `render` (or `resolve`) needs it, for instance to
 * pass to `getTypeDirectiveValues`/`getTypeDirectiveValuesList`.
 *
 * @param values - the values resolved by `resolve`. Empty unless `resolve` is set.
 * @param options - the print options in effect for the node being rendered.
 * @param context - the decorator id, the node, and its schema entity kind, when resolvable.
 *
 * @returns the decorator's content, or a nullish value to skip it.
 */
export type DecoratorRenderer = (
  values: Record<string, unknown>[],
  options: PrintTypeOptions,
  context: DecoratorContext,
) => Maybe<string>;

/**
 * Placement of a decorator relative to a named position.
 *
 * `after`/`before` splice the decorator into the page's section order. `into`
 * instead appends the decorator's (titleless) content into a named slot that
 * is not itself a section — for example the `metadata` line of a type or
 * field heading (badges, tags, permalink), or `description`. When omitted,
 * the decorator is appended after the last built-in section.
 */
export type DecoratorPosition =
  | { after: string; before?: never; into?: never }
  | { after?: never; before: string; into?: never }
  | { after?: never; before?: never; into: string };

/**
 * Decorator configuration options.
 *
 * A decorator is selected by `predicate` (defaulting to matching every node),
 * resolves values with `resolve` (defaulting to none — an empty array), and
 * renders them with `render`. A decorator with no `title` renders bare
 * content rather than a titled section — this is how a badge or an appended
 * description line is expressed: they are not a distinct kind of decorator,
 * only a titleless one placed at a different `position`.
 *
 * There is no dedicated `directive` option: a directive-driven decorator
 * selects its nodes with `predicate: hasDirectiveNamed("name")` and, if it
 * needs the directive's argument values, resolves them with
 * `@graphql-markdown/graphql`'s `getDirectiveFromSchema` combined with
 * `getTypeDirectiveValues`/`getTypeDirectiveValuesList` — both exported for
 * this — inside `resolve` (or `render`, for a definition that does not need
 * a node-specific lookup).
 *
 * @example
 * ```js
 * decorators: {
 *   responses: {
 *     predicate: hasDirectiveNamed("httpResponse"),
 *     title: "Responses",
 *     position: { after: "metadata" },
 *     resolve: (type, options) => {
 *       const directive = getDirectiveFromSchema("httpResponse", options);
 *       return directive ? getTypeDirectiveValuesList(directive, type) : [];
 *     },
 *     render: (values) => values.map((v) => `- \`${v.code}\` ${v.description}`).join("\n"),
 *   },
 * }
 * ```
 */
export interface DecoratorDefinition {
  /** Selects the nodes this decorator applies to. Defaults to matching every node. */
  predicate?: Maybe<DecoratorPredicate>;
  /** Produces the values passed to `render`. Defaults to none (an empty array). */
  resolve?: Maybe<DecoratorResolver>;
  /** Optional heading for the section. Omit for bare/titleless output (a badge, an appended description line). */
  title?: Maybe<string>;
  /** Optional heading level, defaults to `3`. Ignored when `title` is absent. */
  level?: Maybe<number>;
  /** Optional placement relative to another section, or into a named slot. */
  position?: Maybe<DecoratorPosition>;
  /** Callback rendering the decorator's content from the resolved values. */
  render: DecoratorRenderer;
}

/**
 * Map of decorator ids to their configuration.
 *
 * The key is a free-form, unique id — it is not required to name a schema
 * directive. A decorator's id must not collide with a built-in page section
 * name when it produces a titled section.
 */
export type Decorators = Record<string, DecoratorDefinition>;

/**
 * Name of a diff method (e.g. "SCHEMA-DIFF", "SCHEMA-HASH").
 * Accepts any plain string — no casts required.
 */
export type DiffMethodName = string;

/**
 * Diff method as a plain string. Special values "FORCE" and "NONE"
 * are core settings; any other string maps to the legacy diff module.
 */
export type TypeDiffMethod = DiffMethodName;

export type Pointer = UnnormalizedTypeDefPointer;

export interface ConfigOptions {
  /** Base URL for the documentation links */
  baseURL?: Maybe<string>;
  /** Schema changelog ("what changed in the API") configuration */
  changelog?: Maybe<ChangelogConfig>;
  /**
   * Decorators: selects nodes with a predicate (a directive, an entity kind, or
   * any combination) and renders a titled section, a badge, or appended
   * description text for them.
   */
  decorators?: Maybe<Decorators>;
  /** Method to use for diffing schema changes */
  diffMethod?: Maybe<DiffMethodConfig | TypeDiffMethod>;
  /** Documentation framework specific options */
  docOptions?: Maybe<ConfigDocOptions>;
  /** Forces regeneration of all files regardless of changes */
  force?: boolean;
  /** Directive used to group schema types, as an object or a `@directive(field|=fallback)` string */
  groupByDirective?: Maybe<GroupByDirectiveOptions | string>;
  /** Location of the homepage content */
  homepage?: Maybe<string | false>;
  /** Identifier for the project */
  id?: Maybe<string>;
  /** Root path for generating links */
  linkRoot?: Maybe<string>;
  /** List of loaders to use for loading the schema */
  loaders?: Maybe<LoaderOption>;
  /** Package to be used for formatting MDX output */
  formatter?: Maybe<PackageName | string>;
  /** Metadata tags to include in documentation */
  metatags?: Record<string, string>[];
  /** Only document types with these directives */
  onlyDocDirective?: Maybe<DirectiveName | DirectiveName[]>;
  /**
   * Destination for generated pages. Defaults to the local filesystem.
   * Set this to write somewhere that is not a filesystem - a CMS storage API,
   * an object store, an in-memory map.
   */
  outputAdapter?: Maybe<OutputAdapter>;
  /** Use prettier to make the output pretty */
  pretty?: Maybe<boolean>;
  /** Options for printing GraphQL types */
  printTypeOptions?: Maybe<ConfigPrintTypeOptions>;
  /** Root path for the project */
  rootPath?: Maybe<string>;
  /** Location of the GraphQL schema */
  schema?: Maybe<Pointer>;
  /** Skip documenting types with these directives */
  skipDocDirective?: Maybe<DirectiveName | DirectiveName[]>;
  /** Anonymous usage telemetry; `false` opts out */
  telemetry?: boolean;
  /** Temporary directory for processing */
  tmpDir?: Maybe<string>;
}

/**
 * Print type configuration options.
 * Controls how types are rendered in the documentation.
 */
export interface ConfigPrintTypeOptions {
  /** How to handle deprecated items */
  deprecated?: TypeDeprecatedOption;
  /** Configuration for example sections */
  exampleSection?: TypeExampleSectionOption;
  /** Documentation hierarchy structure */
  hierarchy?: TypeHierarchyType;
  /** Whether to prefix fields with parent type names */
  parentTypePrefix?: boolean;
  /** Whether to show type badges */
  typeBadges?: boolean;
}

/**
 * Output formats of the printed configuration.
 */
export type ConfigFormat = "inspect" | "json" | "mjs" | "yaml";

/**
 * Command line interface options.
 * Maps CLI flags to their values.
 */
export interface CliOptions {
  /** Base URL for documentation */
  base?: string;
  /**
   * Whether to output configuration
   * @deprecated Use `printConfig`.
   */
  config?: boolean;
  /** Output format of the printed configuration (`inspect`, `json`, `yaml` or `mjs`) */
  format?: ConfigFormat;
  /** Whether to print the resolved configuration instead of generating the documentation */
  printConfig?: boolean;
  /** How to handle deprecated items */
  deprecated?: TypeDeprecatedOption;
  /** Schema diff method to use */
  diff?: DiffMethodConfig | TypeDiffMethod;
  /** Force regeneration flag */
  force?: boolean;
  /** Directive for grouping */
  groupByDirective?: string;
  /** Homepage location */
  homepage?: string | false;
  /** Generate index files flag */
  index?: boolean;
  /** Root for documentation links */
  link?: string;
  /** Documentation hierarchy type */
  hierarchy?: TypeHierarchyValueType;
  /** Formatter package */
  formatter?: string;
  /** Disable parent type prefix flag */
  noParentType?: boolean;
  /** Disable type badges flag */
  noTypeBadges?: boolean;
  /** Disable custom section header IDs for permalinks */
  noSectionId?: boolean;
  /** Prettify output flag */
  pretty?: boolean;
  /** Output root directory */
  root?: string;
  /** Schema location */
  schema?: Pointer;
  /** Directives to skip */
  skip?: string[] | string;
  /** Directives to only include */
  only?: string[] | string;
  /** Anonymous usage telemetry (`--no-telemetry` sets false) */
  telemetry?: boolean;
  /** Temporary directory */
  tmp?: string;
  /** Regenerate the documentation when the schema changes (development only) */
  watch?: boolean;
  /** Seconds between two polls of a remote schema (requires `watch`) */
  watchInterval?: number;
  /** Empty the output folder before the first run of the watch session (requires `watch`) */
  watchClean?: boolean;
}

/**
 * Core options type that combines config options with required fields.
 * Used as the main configuration type throughout the application.
 */
export type Options = Omit<
  ConfigOptions,
  | "diffMethod"
  | "groupByDirective"
  | "homepage"
  | "linkRoot"
  | "pretty"
  | "rootPath"
> &
  Required<
    Pick<
      ConfigOptions,
      | "docOptions"
      | "metatags"
      | "onlyDocDirective"
      | "printTypeOptions"
      | "skipDocDirective"
    > & {
      /** Base URL for documentation */
      baseURL: string;
      /**
       * Method to use for diffing schema changes.
       * Unlike {@link ConfigOptions.diffMethod}, this is never null nor
       * undefined: `buildConfig` always resolves it (to `NONE`/`FORCE`, a
       * legacy string, or a validated {@link DiffMethodConfig}).
       */
      diffMethod: DiffMethodConfig | TypeDiffMethod;
      /** Homepage file location */
      homepageLocation: Maybe<string | symbol>;
      /** Root for documentation links */
      linkRoot: string;
      /** Directives to only document */
      onlyDocDirective: DirectiveName[];
      /** Output directory */
      outputDir: string;
      /** Whether to prettify output */
      prettify: boolean;
      /** Schema location */
      schemaLocation: Pointer;
      /** Temporary directory */
      tmpDir: string;
      /** `true` when `tmpDir` is the default folder, not set by the user */
      isDefaultTmpDir?: boolean;
      /** Directives to skip */
      skipDocDirective: DirectiveName[];
    }
  > & {
    /** @internal Telemetry decision made by buildConfig */
    telemetryContext?: { trigger?: TelemetryTrigger; option?: boolean };
    /** Grouping directive, always parsed to the object form by `buildConfig` */
    groupByDirective?: Maybe<GroupByDirectiveOptions>;
    /**
     * `true` when the `changelog` option comes from a trusted source
     * (Docusaurus plugin options, or options passed in code) rather than a
     * GraphQL Config file, in any format. Set by `buildConfig` next to
     * `changelog`; forwarded to the changelog package as `runtime.trusted`
     * so an untrusted `changelog.file` must stay inside the project
     * directory while a trusted one may point anywhere. Omitted when no
     * `changelog` is configured.
     *
     * @internal
     */
    changelogTrusted?: boolean;
  };

/**
 * Options passed to the diff module.
 */
export interface DiffOptions {
  /**
   * `true` when the reference folder is the default one chosen by core, and not a user-set `tmpDir`.
   * The diff module only checks the safety of the default folder.
   */
  isDefaultTmpDir?: boolean;
  /**
   * `true` to skip the warning about an unusable reference folder, because the check
   * that ran earlier in the same run already logged it.
   */
  quiet?: boolean;
  /**
   * The configured schema location, for diff modules that read the schema files themselves.
   */
  schemaLocation?: unknown;
}

/**
 * Function type for checking schema changes.
 * Used to determine if documentation needs to be regenerated.
 *
 * @deprecated This legacy contract predates the pluggable diff module system
 * and contradicts {@link DiffModule} (e.g. it lacks `dir`/`method`/
 * `options` parameters and the optional exports). Use {@link DiffModule}'s
 * `checkSchemaChanges` instead.
 */
export type FunctionCheckSchemaChanges = (
  schema: GraphQLSchema,
  tmpDir: string,
  diffMethod?: DiffMethodName,
  options?: DiffOptions,
) => Promise<boolean>;

/**
 * Function type for refreshing the stored schema reference.
 * Called after a successful generation so later runs compare against the latest schema.
 *
 * @deprecated This legacy contract predates the pluggable diff module system
 * and contradicts {@link DiffModule}. Use {@link DiffModule}'s
 * `updateSchemaReference` instead.
 */
export type FunctionUpdateSchemaReference = (
  schema: GraphQLSchema,
  tmpDir: string,
  diffMethod?: DiffMethodName,
  options?: DiffOptions,
) => Promise<void>;

/**
 * Generator options that include logger configuration.
 * Extends base options with optional logger module.
 */
export type GeneratorOptions = Options & {
  /** Module to use for logging */
  loggerModule?: string;
  /**
   * Schema to use instead of loading it from `schemaLocation`. The schema load
   * events are still emitted.
   *
   * @internal Not a user config option: it is only passed programmatically to
   * `generateDocFromSchema` and is never accepted from configuration files.
   */
  preloadedSchema?: GraphQLSchema;
};

/**
 * Configuration for directive-based grouping.
 * Specifies how to group schema items using directives.
 */
export interface GroupByDirectiveOptions {
  /** Directive to use for grouping */
  directive: DirectiveName;
  /** Field in the directive containing group name */
  field: string;
  /** Default group for items without the directive */
  fallback?: string;
}

/**
 * Map of GraphQL schema loaders by class name.
 * Associates loader class names with their configuration.
 */
export type LoaderOption = Record<ClassName, PackageConfig | PackageName>;

/**
 * Base configuration options for packages.
 * Extends base loader options with root type settings.
 */
export type PackageOptionsConfig = BaseLoaderOptions & RootTypes;

/**
 * Complete package configuration object.
 * Specifies the module and its options.
 */
export interface PackageConfig {
  /** NPM package name of the module */
  module: PackageName;
  /** Configuration options for the module */
  options?: PackageOptionsConfig;
}

/**
 * Root type configuration for a GraphQL schema.
 * Maps operation types to their root type names.
 */
export interface RootTypes {
  /** Name of the Query root type */
  query?: string;
  /** Name of the Mutation root type */
  mutation?: string;
  /** Name of the Subscription root type */
  subscription?: string;
}

export type PackageName = string & { _opaque: typeof PACKAGE_NAME };
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- used in opaque type pattern
declare const PACKAGE_NAME: unique symbol;

export type ClassName = string & { _opaque: typeof CLASS_NAME };
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- used in opaque type pattern
declare const CLASS_NAME: unique symbol;

export type LocationPath = string & { _opaque: typeof LOCATION_PATH };
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- used in opaque type pattern
declare const LOCATION_PATH: unique symbol;

// Re-export event system types from event.d.ts
export type {
  BeforeComposePageTypeHook,
  DefaultAction,
  DiffCheckEvent,
  DiffCheckEventData,
  DiffCheckHook,
  GenerateIndexMetafileHook,
  ICancellableEvent,
  PrintCodeHook,
  PrintTypeHook,
  RenderFilesHook,
  RenderHomepageHook,
  RenderRootTypesHook,
  RenderTypeEntitiesHook,
  SchemaLoadHook,
} from "./event.ts";

// Re-export changelog types from changelog.ts
export type { ChangelogBadgesSettings, ChangelogConfig } from "./changelog.ts";

// Re-export diff module types from diff.ts
export type {
  DiffMethodConfig,
  DiffModule,
  DiffModuleGuard,
  SchemaChange,
} from "./diff.ts";

/**
 * Metadata information about the documentation generator framework.
 *
 * @remarks
 * This type contains optional information about the framework used to generate
 * the GraphQL documentation, including its name and version.
 *
 * @property generatorFrameworkName - The name of the generator framework (e.g., "docusaurus", "vuepress")
 * @property generatorFrameworkVersion - The version of the generator framework
 */
export type MetaInfo = Maybe<{
  generatorFrameworkName?: Maybe<string>;
  generatorFrameworkVersion?: Maybe<string>;
}>;
