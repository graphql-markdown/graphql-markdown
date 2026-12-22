/**
 * Change badges ("New" / "Updated"): resolves the name-keyed badge index built
 * by the optional `@graphql-markdown/changelog` package into a lookup keyed by
 * the schema objects the printer renders, so namespaced operations, custom
 * root types and grouped types are matched by identity, not by name.
 *
 * @packageDocumentation
 */
import {
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
} from "graphql";

import type {
  ChangeBadge,
  ChangeBadgeIndex,
  ChangeBadgeLookup,
  GraphQLSchema,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import { loadChangelogModule, type ChangelogEntryLike } from "./loader.ts";

/** Separator between a type name and a member name in an index key. */
const MEMBER_SEPARATOR = ".";

/**
 * Finds the schema object of a member (field, input field or enum value).
 *
 * @param schema - The current schema
 * @param typeName - The name of the parent type
 * @param memberName - The name of the member
 * @returns The member object, or `undefined` when the schema has none
 */
const findMember = (
  schema: GraphQLSchema,
  typeName: string,
  memberName: string,
): object | undefined => {
  const type = schema.getType(typeName);
  if (isEnumType(type)) {
    return type.getValue(memberName) ?? undefined;
  }
  if (isObjectType(type) || isInterfaceType(type) || isInputObjectType(type)) {
    const fields = type.getFields();
    // `hasOwn` keeps names such as "constructor" from matching the prototype
    return Object.hasOwn(fields, memberName) ? fields[memberName] : undefined;
  }
  return undefined;
};

/**
 * Resolves a name-keyed badge index against a schema.
 *
 * Keys naming an entity absent from the schema (removed, renamed) are skipped.
 *
 * @param index - The badges by `"Type"` or `"Type.member"` key
 * @param schema - The current schema
 * @returns The badges by schema object
 */
export const resolveChangeBadges = (
  index: ChangeBadgeIndex,
  schema: GraphQLSchema,
): Map<object, ChangeBadge> => {
  const badges = new Map<object, ChangeBadge>();
  for (const [key, badge] of index) {
    const separator = key.indexOf(MEMBER_SEPARATOR);
    const entity =
      separator === -1
        ? (schema.getType(key) ?? undefined)
        : findMember(
            schema,
            key.slice(0, separator),
            key.slice(separator + MEMBER_SEPARATOR.length),
          );
    if (entity !== undefined) {
      badges.set(entity, badge);
    }
  }
  return badges;
};

/**
 * Whether any change of the entries reports a change path and a category,
 * which the badges are built from.
 *
 * @param entries - The changelog entries
 * @returns `true` when at least one change carries both
 */
const hasStructuredChanges = (entries: ChangelogEntryLike[]): boolean => {
  return entries.some((entry) => {
    return entry.changes.some((change) => {
      return change.changePath !== undefined && change.category !== undefined;
    });
  });
};

/**
 * Builds the change badge lookup of the latest schema version.
 *
 * Never throws: when the entries or the changelog package are unavailable, a
 * warning is logged and no badges are shown.
 *
 * @param entries - The loaded changelog entries, `undefined` when unavailable
 * @param schema - The current schema
 * @returns The lookup, or `undefined` when there is no badge to show
 *
 * @internal
 */
export const loadChangeBadges = async (
  entries: ChangelogEntryLike[] | undefined,
  schema: GraphQLSchema,
): Promise<ChangeBadgeLookup | undefined> => {
  try {
    if (entries === undefined) {
      log(
        "The change badges are not shown: the changelog could not be loaded.",
        LogLevel.warn,
      );
      return undefined;
    }
    if (entries.length > 0 && !hasStructuredChanges(entries)) {
      log(
        "The change badges are not shown: the diff module does not report the changePath and category of the changes. Use @graphql-markdown/diff-inspector or a custom diff module reporting them.",
        LogLevel.warn,
      );
      return undefined;
    }
    const changelogModule = await loadChangelogModule(true);
    if (changelogModule === undefined) {
      return undefined;
    }
    const badges = resolveChangeBadges(
      changelogModule.buildChangeBadgeIndex(entries),
      schema,
    );
    return badges.size > 0 ? badges : undefined;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    log(`The change badges are not shown: ${detail}.`, LogLevel.warn);
    return undefined;
  }
};
