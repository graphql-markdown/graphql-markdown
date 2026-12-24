/**
 * Default values and the enumerations they are made of.
 *
 * @packageDocumentation
 */

import type {
  ConfigOptions,
  ConfigPrintTypeOptions,
  DirectiveName,
  TypeHierarchyObjectType,
} from "@graphql-markdown/types";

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
 * Documentation website URL for reference in error messages and help text.
 * @public
 */
export const DOCS_URL = "https://graphql-markdown.dev/docs" as const;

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
