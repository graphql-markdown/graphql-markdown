/**
 * Module for the "New" / "Updated" change badges of schema entities.
 * The badges come from the `changeBadges` lookup set by core from the
 * changelog; nothing is printed when the lookup is absent or has no entry.
 * @module
 */

import type {
  Badge,
  ChangeBadge,
  MDXString,
  PrintTypeOptions,
} from "@graphql-markdown/types";

import { printBadge } from "./badge.ts";

/** Badge texts and CSS class names by change badge kind. */
export const CHANGE_BADGES: Readonly<Record<ChangeBadge, Badge>> = {
  new: { text: "New", classname: "CHANGE_NEW" },
  updated: { text: "Updated", classname: "CHANGE_UPDATED" },
};

/**
 * Renders the change badge of a schema entity.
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
