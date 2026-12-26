/**
 * Folders of the `api` hierarchy, shared by the renderer (which writes the
 * pages) and the printer (which links to them) so that both always agree.
 */
import type { ApiGroupOverrideType, Maybe } from "@graphql-markdown/types";

import { isApiType } from "./guard.ts";

/**
 * Default folder names of the `api` hierarchy.
 *
 * @property operations Folder of operations (queries, mutations, subscriptions) and executable directives
 * @property types Folder of the other entities
 */
export const API_GROUPS: Required<ApiGroupOverrideType> = {
  operations: "operations",
  types: "types",
} as const;

/**
 * Gets the `api` hierarchy folder name of a schema entity.
 *
 * The name is returned as configured: callers turn it into a path segment.
 *
 * @param type - The GraphQL schema entity to categorize
 * @param groups - Optional custom folder names
 * @returns The folder name where the entity belongs
 *
 * @example
 * ```typescript
 * getApiGroupFolder(queryType); // "operations"
 * getApiGroupFolder(queryType, { operations: "queries" }); // "queries"
 * ```
 */
export const getApiGroupFolder = (
  type: unknown,
  groups?: Maybe<ApiGroupOverrideType | boolean>,
): string => {
  const folderNames =
    groups && typeof groups === "object"
      ? { ...API_GROUPS, ...groups }
      : API_GROUPS;
  return isApiType(type) ? folderNames.operations : folderNames.types;
};
