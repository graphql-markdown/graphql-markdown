import type {
  CollapsibleOption,
  GraphQLDirective,
  GraphQLSchema,
  Maybe,
  PrintTypeOptions,
  PrinterConfigPrintTypeOptions,
  SchemaEntitiesGroupMap,
  SectionLevelValue,
} from "@graphql-markdown/types";

import {
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXBullet,
  formatMDXDetails,
  formatMDXFrontmatter,
  formatMDXLink,
  formatMDXNameEntity,
  formatMDXPermalink,
  formatMDXSpecifiedByLink,
} from "@graphql-markdown/formatters/defaults";

export enum TypeHierarchy {
  API = "api",
  // Used only by unit tests for direct whitebox coverage.
  ENTITY = "entity",
  FLAT = "flat",
}

/** Default heading depth (`###`) for a section when none is requested. */
export const DEFAULT_SECTION_LEVEL = 3;
/** Heading depth (`####`) for items nested under a section. */
export const ITEM_SECTION_LEVEL = 4;
/** Heading depth (`#####`) for arguments nested under an item; the deepest level used. */
export const ARGUMENT_SECTION_LEVEL = 5;

export enum SectionLevels {
  /**
   * @deprecated Use `SectionLevels.LEVEL` instead.
   */
  // Reserved for future usage.
  NONE = "",
  LEVEL = "#",
}

export const PRINT_TYPE_DEFAULT_OPTIONS: Required<
  Omit<PrinterConfigPrintTypeOptions, "exampleSection">
> & {
  exampleSection: PrintTypeOptions["exampleSection"];
} = {
  deprecated: "default" as const,
  exampleSection: undefined,
  metatags: [] as const,
  parentTypePrefix: true as const,
  typeBadges: true as const,
  hierarchy: { [TypeHierarchy.API]: {} } as const,
};

/**
 * Clean runtime options passed through the printer.
 */
export const DEFAULT_OPTIONS: Required<
  Omit<
    PrintTypeOptions,
    | "changeBadges"
    | "collapsible"
    | "decorators"
    | "entity"
    | "exampleSection"
    | "formatCategoryFolderName"
    | "formatMDXTitle"
    | "groups"
    | "level"
    | "meta"
    | "onlyDocDirectives"
    | "parentType"
    | "schema"
    | "skipDocDirectives"
  >
> & {
  changeBadges: PrintTypeOptions["changeBadges"];
  collapsible: Maybe<CollapsibleOption>;
  decorators: PrintTypeOptions["decorators"];
  entity: PrintTypeOptions["entity"];
  exampleSection: PrintTypeOptions["exampleSection"];
  formatMDXTitle: PrintTypeOptions["formatMDXTitle"];
  groups: Maybe<SchemaEntitiesGroupMap>;
  level: Maybe<SectionLevelValue>;
  onlyDocDirectives: GraphQLDirective[];
  parentType: Maybe<string>;
  schema: Maybe<GraphQLSchema>;
  skipDocDirectives: GraphQLDirective[];
} = {
  deprecated: PRINT_TYPE_DEFAULT_OPTIONS.deprecated,
  basePath: "/" as const,
  changeBadges: undefined,
  collapsible: undefined,
  decorators: undefined,
  entity: undefined,
  exampleSection: undefined,
  groups: undefined,
  frontMatter: {},
  level: undefined,
  metatags: PRINT_TYPE_DEFAULT_OPTIONS.metatags,
  onlyDocDirectives: [] as const,
  operationNamespaceParts: null,
  parentType: undefined,
  parentTypePrefix: PRINT_TYPE_DEFAULT_OPTIONS.parentTypePrefix,
  schema: undefined,
  skipDocDirectives: [] as const,
  typeBadges: PRINT_TYPE_DEFAULT_OPTIONS.typeBadges,
  withAttributes: false as const,
  sectionHeaderId: true as const,
  hierarchy: PRINT_TYPE_DEFAULT_OPTIONS.hierarchy,
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXBullet,
  formatMDXDetails,
  formatMDXFrontmatter,
  formatMDXLink,
  formatMDXNameEntity,
  formatMDXPermalink,
  formatMDXSpecifiedByLink,
  formatMDXTitle: undefined,
};
