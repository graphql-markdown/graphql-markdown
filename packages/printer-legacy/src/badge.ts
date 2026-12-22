/**
 * Module for handling GraphQL type badges in MDX documentation.
 * Provides functionality to generate and format badges for different GraphQL types
 * and their properties like deprecation status, nullability, and relationships.
 * @module
 */

import type {
  Badge,
  ChangeBadge,
  GraphQLType,
  MDXString,
  Maybe,
  PrintTypeOptions,
  SchemaEntitiesGroupMap,
  SchemaEntity,
} from "@graphql-markdown/types";

import { escapeMDX } from "@graphql-markdown/utils";

import {
  getNamedType,
  isDeprecated,
  isListType,
  isNamedType,
  isNonNullType,
} from "@graphql-markdown/graphql";

import { getCategoryLocale } from "./link.ts";
import { getGroup } from "./group.ts";
import { createDefaultFormatter } from "./formatter.ts";
import { ARGUMENT_SECTION_LEVEL } from "./const/options.ts";
import { DEPRECATED, NON_NULL } from "./const/strings.ts";

export const CSS_BADGE_CLASSNAME = {
  DEPRECATED: "DEPRECATED",
  RELATION: "RELATION",
  NON_NULL: "NON_NULL",
};

/**
 * Gets an array of badges for a given GraphQL type.
 * @param type - The GraphQL type to generate badges for
 * @param groups - Optional map of schema entities to their groups
 * @returns Array of Badge objects containing text and optional classnames
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getTypeBadges = (
  type: unknown,
  groups?: Maybe<SchemaEntitiesGroupMap>,
): Badge[] => {
  if (typeof type !== "object" || type === null) {
    return [];
  }

  const badges: Badge[] = [];
  const rootType = ("type" in type ? type.type : type) as Maybe<GraphQLType>;

  if (isDeprecated(type)) {
    badges.push({
      text: DEPRECATED,
      classname: CSS_BADGE_CLASSNAME.DEPRECATED,
    });
  }

  if (isNonNullType(rootType)) {
    badges.push({
      text: NON_NULL,
      classname: CSS_BADGE_CLASSNAME.NON_NULL,
    });
  }

  if (isListType(rootType)) {
    badges.push({ text: "list" });
  }

  const category = getCategoryLocale(getNamedType(rootType));
  if (category) {
    badges.push({ text: category });
  }

  if (groups) {
    const typeCategory = (
      typeof category === "string" ? category : category?.plural
    ) as SchemaEntity;
    const group = getGroup(rootType, groups, typeCategory);
    if (group && group !== "") {
      badges.push({ text: group });
    }
  }

  return badges;
};

/**
 * Formats a single badge into MDX string format.
 * @param badge - The badge object containing text and optional classname
 * @param options - Options containing the formatter for badges
 * @returns Formatted MDX string representation of the badge
 */
export const printBadge = (
  { text, classname }: Badge,
  options: PrintTypeOptions,
): MDXString => {
  const textString = escapeMDX(typeof text === "object" ? text.singular : text);
  const badge = { text: textString, classname } as Badge;

  // Use the formatter from options (either custom or default)
  if (options.formatMDXBadge) {
    return options.formatMDXBadge(badge);
  }

  // Fallback to default formatter (should not happen if Printer.init was called)
  return createDefaultFormatter().formatMDXBadge(badge);
};

/**
 * Formats an array of badges into a space-joined MDX string.
 * @param badges - Array of badge objects to format
 * @param options - Options containing the formatter for badges
 * @returns Space-joined MDX string of all badges, or empty string if none
 */
export const formatBadges = (
  badges: Badge[],
  options: PrintTypeOptions,
): MDXString | string => {
  if (badges.length === 0) {
    return "";
  }
  return badges
    .map((badge) => {
      return printBadge(badge, options);
    })
    .join(" ");
};

/**
 * Generates and formats all applicable badges for a GraphQL type.
 * @param type - The GraphQL type to generate badges for
 * @param options - Options for printing/formatting the badges
 * @returns Formatted MDX string containing all badges, or empty string if no badges or badges disabled
 */
export const printBadges = (
  type: unknown,
  options: PrintTypeOptions,
): MDXString | string => {
  if (
    !("typeBadges" in options) ||
    typeof options.typeBadges !== "boolean" ||
    !options.typeBadges
  ) {
    return "";
  }

  return formatBadges(getTypeBadges(type, options.groups), options);
};

/** Badge texts and CSS class names by change badge kind. */
export const CHANGE_BADGES: Readonly<Record<ChangeBadge, Badge>> = {
  new: { text: "New", classname: "CHANGE_NEW" },
  updated: { text: "Updated", classname: "CHANGE_UPDATED" },
};

/**
 * Renders the change badge of a schema entity.
 * The badges come from the `changeBadges` lookup set by core from the
 * changelog; nothing is printed when the lookup is absent or has no entry.
 * @param entity - The GraphQL schema object (type, field, input field or enum value)
 * @param options - Print options, carrying the `changeBadges` lookup and the formatter
 * @returns The formatted badge, or an empty string when the entity has none
 */
export const printChangeBadge = (
  entity: unknown,
  options: PrintTypeOptions,
): MDXString | string => {
  if (!options.changeBadges || typeof entity !== "object" || entity === null) {
    return "";
  }
  const change = options.changeBadges.get(entity);
  return change ? printBadge(CHANGE_BADGES[change], options) : "";
};

/**
 * Renders the change badge of a member entry (field, input field or enum value).
 * Arguments and named types listed as links (union members, interfaces,
 * implementations) never get one: only their own type page does, through
 * {@link printChangeBadge}.
 * @param entity - The GraphQL schema object listed in a section
 * @param options - Print options, carrying the `changeBadges` lookup and the formatter
 * @returns The formatted badge, or an empty string when the entity has none
 */
export const printMemberChangeBadge = (
  entity: unknown,
  options: PrintTypeOptions,
): MDXString | string => {
  return options.level === ARGUMENT_SECTION_LEVEL || isNamedType(entity)
    ? ""
    : printChangeBadge(entity, options);
};
