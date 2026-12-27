/**
 * Module for handling links and link-related operations in GraphQL Markdown printer.
 * Provides utilities for creating, formatting, and managing links to GraphQL types and operations.
 * @packageDocumentation
 */

import type {
  CategoryFolder,
  GraphQLType,
  MDXString,
  Maybe,
  PrintLinkOptions,
  PrintTypeOptions,
  SchemaEntity,
  TypeDeprecatedOption,
  TypeHierarchyObjectType,
  TypeHierarchyValueType,
  TypeLink,
  TypeLocale,
} from "@graphql-markdown/types";

import {
  getApiGroupFolder,
  getNamedType,
  getTypeName,
  hasDirective,
  isDeprecated,
  isDirectiveType,
  isEnumType,
  isInputType,
  isInterfaceType,
  isLeafType,
  isListType,
  isNonNullType,
  isObjectType,
  isOperation,
  isPagelessType,
  isScalarType,
  isUnionType,
} from "@graphql-markdown/graphql";

import {
  hasStringProperty,
  pathUrl,
  slugify,
  toString,
} from "@graphql-markdown/utils";

import { getGroupLabel } from "./group.ts";
import { DEPRECATED, ROOT_TYPE_LOCALE } from "./const/strings.ts";
import { TypeHierarchy } from "./const/options.ts";

// Published by earlier versions, so they stay importable from this module.
export {
  /** @deprecated Use `API_GROUPS` from `@graphql-markdown/graphql`. */
  API_GROUPS,
  /** @deprecated Use `getApiGroupFolder` from `@graphql-markdown/graphql`. */
  getApiGroupFolder as getLinkApiGroupFolder,
} from "@graphql-markdown/graphql";

/**
 * Checks if a type has printable directives based on the provided options.
 *
 * @param type - The GraphQL type to check
 * @param options - Configuration options for directive printing (`deprecated`, `onlyDocDirectives`, `skipDocDirectives`)
 * @returns `true` if the type should be printed, `false` otherwise
 */
export const hasPrintableDirective = (
  type: unknown,
  options?: Pick<
    PrintTypeOptions,
    "deprecated" | "onlyDocDirectives" | "skipDocDirectives"
  >,
): boolean => {
  if (!type) {
    return false;
  }

  if (!options) {
    return true;
  }

  const skipDirective =
    "skipDocDirectives" in options && options.skipDocDirectives
      ? hasDirective(type, options.skipDocDirectives)
      : false;

  const skipDeprecated =
    "deprecated" in options &&
    options.deprecated === "skip" &&
    isDeprecated(type);

  const onlyDirective =
    "onlyDocDirectives" in options && options.onlyDocDirectives
      ? hasDirective(type, options.onlyDocDirectives, true)
      : true;

  return !skipDirective && !skipDeprecated && onlyDirective;
};

/**
 * Gets the locale category for a given GraphQL type.
 *
 * @param type - The GraphQL type to get the category for
 * @returns The locale category for the type, or `undefined` if not found
 */
export const getCategoryLocale = (type: unknown): Maybe<TypeLocale> => {
  switch (true) {
    case isDirectiveType(type):
      return ROOT_TYPE_LOCALE.DIRECTIVE;
    case isEnumType(type):
      return ROOT_TYPE_LOCALE.ENUM;
    case isInputType(type):
      return ROOT_TYPE_LOCALE.INPUT;
    case isInterfaceType(type):
      return ROOT_TYPE_LOCALE.INTERFACE;
    case isObjectType(type):
      return ROOT_TYPE_LOCALE.TYPE;
    case isOperation(type):
      return ROOT_TYPE_LOCALE.OPERATION;
    case isScalarType(type):
      return ROOT_TYPE_LOCALE.SCALAR;
    case isUnionType(type):
      return ROOT_TYPE_LOCALE.UNION;
  }
  return undefined;
};

/**
 * Gets the folder name for a link category based on the GraphQL type and operation locale.
 *
 * @param type - The GraphQL type to get the folder name for
 * @param operationLocale - The locale of the operation
 * @returns The folder name for the link category, or `undefined` if not found
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getLinkCategoryFolder = (
  type: unknown,
  operationLocale?: Maybe<TypeLocale>,
): Maybe<string> => {
  const categoryLocale = getCategoryLocale(type);

  if (!categoryLocale) {
    return undefined;
  }

  // special case for relation map
  if (categoryLocale === ROOT_TYPE_LOCALE.OPERATION) {
    if (!operationLocale) {
      return undefined;
    }
    return typeof operationLocale === "object"
      ? operationLocale.plural
      : operationLocale;
  }

  return typeof categoryLocale === "object"
    ? categoryLocale.plural
    : categoryLocale;
};

/**
 * Checks if the options include the `withAttributes` attribute.
 *
 * @param options - The options to check
 * @returns `true` if the options include `withAttributes`, `false` otherwise
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const hasOptionWithAttributes = (options: PrintLinkOptions): boolean => {
  return "withAttributes" in options && options.withAttributes === true;
};

/**
 * Checks if the options include the `parentTypePrefix` attribute.
 *
 * @param options - The options to check
 * @returns `true` if the options include `parentTypePrefix`, `false` otherwise
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const hasOptionParentType = (options: PrintLinkOptions): boolean => {
  return (
    "parentTypePrefix" in options &&
    options.parentTypePrefix === true &&
    "parentType" in options &&
    options.parentType !== undefined
  );
};

/**
 * Gets the folder name for deprecated types based on the GraphQL type and deprecation option.
 *
 * @param type - The GraphQL type to get the folder name for
 * @param option - The deprecation option
 * @returns The folder name for deprecated types
 */
const getLinkDeprecatedFolder = (
  type: unknown,
  option: Maybe<TypeDeprecatedOption>,
): string => {
  return option === "group" && isDeprecated(type) ? DEPRECATED : "";
};

const isHierarchy = (
  options: Maybe<PrintLinkOptions>,
  hierarchy: TypeHierarchyValueType,
): options is PrintLinkOptions & { hierarchy: TypeHierarchyObjectType } => {
  return options?.hierarchy?.[hierarchy] !== undefined;
};

/**
 * Resolves the namespace folder segments and final filename slug for an
 * operation link, matching the two layouts `renderer.ts` can write: nested
 * category/namespace folders normally, or — under flat hierarchy, where
 * `renderTypeEntities` writes one file per operation using the full dotted
 * name (e.g. `queries-analytics-aggregate-tournaments.mdx`) — a single
 * flattened filename with no namespace subfolders.
 *
 * @param isFlat - Whether the flat hierarchy option is active
 * @param category - The resolved category, used as a folder (non-flat) or filename prefix (flat)
 * @param name - The full, possibly dotted, operation name
 * @param operationNameParts - `name` split on "." for namespaced operations, empty otherwise
 * @param operationLeafName - The last part of `operationNameParts`, or the type's display name
 * @returns The namespace folder segments (empty under flat hierarchy) and the final leaf slug
 */
const getOperationPathSegments = (
  isFlat: boolean,
  category: Maybe<string>,
  name: string,
  operationNameParts: string[],
  operationLeafName: string,
): { namespaceFolders: string[]; leafSegment: string } => {
  const flatCategoryPrefix = isFlat && category ? `${slugify(category)}-` : "";

  return {
    namespaceFolders: isFlat
      ? []
      : operationNameParts.slice(0, -1).map((folder) => {
          return slugify(folder);
        }),
    leafSegment: `${flatCategoryPrefix}${slugify(
      isFlat && operationNameParts.length > 0 ? name : operationLeafName,
    )}`,
  };
};

/**
 * Builds the fully qualified name used for the in-page anchor id, keeping the
 * namespace of a dotted parent type (e.g. `analytics.Stats`).
 *
 * @param name - The name of the type
 * @param options - Configuration options for link generation
 * @returns The parent-qualified name when the parent type is namespaced, otherwise `name`
 */
const getQualifiedName = (name: string, options: PrintLinkOptions): string => {
  return typeof options.parentType === "string" &&
    options.parentType.includes(".")
    ? `${options.parentType}.${name}`
    : name;
};

/**
 * Resolves the deprecated and custom group folders of a link.
 * Flat hierarchy has no folders, so every segment is empty.
 *
 * @param type - The GraphQL type the link points to
 * @param category - The resolved category folder of the type
 * @param isFlat - Whether the flat hierarchy option is active
 * @param options - Configuration options for link generation
 * @returns The deprecated folder segment and the group name, in URL order
 */
const getLinkFolders = (
  type: unknown,
  category: string,
  isFlat: boolean,
  options: PrintLinkOptions,
): {
  deprecatedFolder: string;
  groupName: string;
} => {
  if (isFlat) {
    return { deprecatedFolder: "", groupName: "" };
  }

  return {
    deprecatedFolder: getLinkDeprecatedFolder(type, options.deprecated),
    groupName: options.groups
      ? getGroupLabel(type, options.groups, category as SchemaEntity)
      : "",
  };
};

/**
 * Applies the optional category folder formatter to a non-empty folder.
 *
 * @param folder - The folder segment to format
 * @param options - Configuration options for link generation
 * @param description - Level of the folder
 * @returns The formatted folder, or `folder` unchanged when empty or no formatter is set
 */
const formatLinkFolder = (
  folder: string,
  options: PrintLinkOptions,
  description: CategoryFolder,
): string => {
  // A group name can have an empty slug and still own an ordered folder (`01-`)
  const name = description.registeredName ?? folder;
  return name && options.formatCategoryFolderName
    ? options.formatCategoryFolderName(folder, description)
    : folder;
};

/**
 * Resolves the folder of the `api` hierarchy, custom names included. The default
 * name is passed to the formatter so that it positions a renamed folder like the
 * default one.
 *
 * @param type - The GraphQL type the link points to
 * @param options - Configuration options for link generation
 * @returns The folder segment, or an empty string outside the `api` hierarchy
 */
const getFormattedApiGroupFolder = (
  type: unknown,
  options: PrintLinkOptions,
): string => {
  if (
    isHierarchy(options, TypeHierarchy.FLAT) ||
    !isHierarchy(options, TypeHierarchy.API)
  ) {
    return "";
  }

  const folder = getApiGroupFolder(type, options.hierarchy[TypeHierarchy.API]);
  const defaultFolder = getApiGroupFolder(type);

  if (options.formatCategoryFolderName) {
    return options.formatCategoryFolderName(folder, {
      level: "api",
      registeredName: defaultFolder,
    });
  }

  // Default names are path segments already; custom ones may not be
  return folder === defaultFolder ? folder : slugify(folder);
};

/**
 * Splits a dotted operation name into its namespace parts.
 *
 * @param type - The GraphQL type the link points to
 * @param name - The full, possibly dotted, name
 * @returns The non-empty name parts for namespaced operations, empty otherwise
 */
const getOperationNameParts = (type: unknown, name: string): string[] => {
  return isOperation(type) && name.includes(".")
    ? name.split(".").filter(Boolean)
    : [];
};

/**
 * Converts a GraphQL type to a link object.
 *
 * @param type - The GraphQL type to convert
 * @param name - The name of the type
 * @param operation - The locale of the operation
 * @param options - Configuration options for link generation
 * @returns The link object for the type
 */
export const toLink = (
  type: unknown,
  name: string,
  operation: Maybe<TypeLocale>,
  options: PrintLinkOptions,
): TypeLink => {
  const fallback: TypeLink = {
    text: name,
    url: "#",
    id: slugify(getQualifiedName(name, options)),
  };

  if (typeof type !== "object" || type === null) {
    return fallback;
  }

  // GraphQL overload resolution can include a void branch in this monorepo; runtime value is a named type here.
  // eslint-disable-next-line @typescript-eslint/no-confusing-void-expression
  const graphQLNamedType = getNamedType(type as never);

  // The directives are on the named type, not on its list or non-null wrappers
  if (!hasPrintableDirective(graphQLNamedType, options)) {
    return fallback;
  }

  const isFlat = isHierarchy(options, TypeHierarchy.FLAT);

  // Under flat hierarchy there are no folders to keep same-named entities of
  // different kinds apart (a `type User` and a `Query.user` field both
  // slugify to "user") — `renderer.ts`'s `renderTypeEntities` prefixes the
  // actual filename with the entity kind (e.g. `objects-user.mdx`) to stay
  // unique, so the link generated here has to build the exact same prefix
  // or it would point at a file that doesn't exist.
  const category: Maybe<string> = getLinkCategoryFolder(
    graphQLNamedType,
    operation,
  );

  // Arguments, fields and other entities without a category have no page of
  // their own in either layout, so they keep the in-page fallback link, as do
  // root and namespace types.
  if (!category || isPagelessType(graphQLNamedType, options.schema)) {
    return fallback;
  }

  const { deprecatedFolder, groupName } = getLinkFolders(
    type,
    category,
    isFlat,
    options,
  );

  const text = hasStringProperty(graphQLNamedType, "name")
    ? graphQLNamedType.name
    : toString(graphQLNamedType);

  const operationNameParts = getOperationNameParts(type, name);
  const operationLeafName = operationNameParts.at(-1) ?? text;

  const { namespaceFolders, leafSegment } = getOperationPathSegments(
    isFlat,
    category,
    name,
    operationNameParts,
    operationLeafName,
  );

  const url = pathUrl.join(
    options.basePath,
    formatLinkFolder(deprecatedFolder, options, { level: "deprecated" }),
    formatLinkFolder(groupName && slugify(groupName), options, {
      level: "group",
      registeredName: groupName,
    }),
    getFormattedApiGroupFolder(type, options),
    isFlat ? "" : formatLinkFolder(category, options, { level: "category" }),
    ...namespaceFolders,
    leafSegment,
  );

  const link = {
    text,
    url,
  } as TypeLink;

  if (options.formatMDXLink) {
    return options.formatMDXLink(link);
  }

  return link;
};

/**
 * Gets the link for a relation based on the category, type, and options.
 *
 * @param category - The locale category of the relation
 * @param type - The GraphQL type of the relation
 * @param options - Configuration options for link generation
 * @returns The link object for the relation, or `undefined` if not found
 */
export const getRelationLink = (
  category: Maybe<TypeLocale>,
  type: unknown,
  options: PrintLinkOptions,
): Maybe<TypeLink> => {
  if (
    !category ||
    typeof type !== "object" ||
    type === null ||
    !("name" in type)
  ) {
    return undefined;
  }
  return toLink(type, type.name as string, category, options);
};

/**
 * Prints the attributes of a link based on the GraphQL type.
 *
 * @param type - The GraphQL type to print attributes for
 * @param text - The text to append attributes to
 * @returns The text with appended attributes
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const printLinkAttributes = (
  type: unknown,
  text: Maybe<string> = "",
): string => {
  if (typeof type !== "object" || type === null) {
    return text ?? "";
  }

  if (!isLeafType(type) && "ofType" in type && type.ofType !== undefined) {
    text = printLinkAttributes(type.ofType, text);
  }

  if (isListType(type)) {
    return `[${text}]`;
  }

  if (isNonNullType(type)) {
    return `${text}!`;
  }

  return text ?? "";
};

/**
 * Determines whether the provided argument is a valid {@link TypeLink} object.
 *
 * Checks that the argument is a non-null object containing both `text` and `url` properties,
 * and that both properties are strings.
 *
 * @param arg - The value to check.
 * @returns `true` if the argument is a {@link TypeLink}, otherwise `false`.
 */
const isLinkType = (arg: unknown): arg is TypeLink => {
  return (
    typeof arg === "object" &&
    arg !== null &&
    hasStringProperty(arg, "text") &&
    hasStringProperty(arg, "url")
  );
};

/**
 * Prints a link for a GraphQL type based on the provided options.
 *
 * @param arg - The GraphQL type or link object to print a link for
 * @param options - Configuration options for link generation
 * @returns The formatted link as a string
 */
export const printLink = <T>(
  arg: Maybe<TypeLink> | T,
  options: PrintLinkOptions,
): string => {
  if (typeof arg !== "object" || arg === null) {
    return "";
  }

  let link: TypeLink;
  if (isLinkType(arg)) {
    link = arg;
  } else {
    const namedType = getNamedType(arg as unknown as GraphQLType);
    // A type named in a signature is not a heading: without a page (pageless or
    // hidden), it has no anchor to link to either
    if (
      isPagelessType(namedType, options.schema) ||
      !hasPrintableDirective(namedType, options)
    ) {
      const name = getTypeName(namedType);
      return hasOptionWithAttributes(options)
        ? options.formatMDXNameEntity!(printLinkAttributes(arg, name))
        : options.formatMDXNameEntity!(name, options.parentType);
    }
    link = toLink(arg, getTypeName(arg, toString(arg)), undefined, options);
  }

  const printFormattedLink = (text: string, link: TypeLink): string => {
    // create a permalink if url is not provided or is just a hash
    if ((!link.url || link.url === "#") && typeof link.id === "string") {
      // without section header ids, the heading id is generated by the
      // framework from the whole heading text (badges included), so there is
      // no known anchor to link to: print the text alone, not a dead `#` link
      if (!options.sectionHeaderId) {
        return text;
      }
      return `[${text}](#${link.id})`;
    }
    return `[${text}](${link.url})`;
  };

  if (!hasOptionWithAttributes(options)) {
    const textWithAttribute = options.formatMDXNameEntity!(
      link.text,
      options.parentType,
    );
    return printFormattedLink(textWithAttribute, link);
  }

  const text = printLinkAttributes(arg, link.text);

  return printFormattedLink(options.formatMDXNameEntity!(text), link);
};

/**
 * Prints a parent link for a GraphQL type based on the provided options.
 *
 * @param type - The GraphQL type to print a parent link for
 * @param options - Configuration options for link generation
 * @returns The formatted parent link as a string or MDX string
 */
export const printParentLink = (
  type: unknown,
  options: PrintLinkOptions,
): MDXString | string => {
  if (typeof type !== "object" || type === null || !("type" in type)) {
    return "";
  }

  return options.formatMDXBullet!(
    printLink(type.type, {
      ...options,
      withAttributes: true,
    }),
  );
};
