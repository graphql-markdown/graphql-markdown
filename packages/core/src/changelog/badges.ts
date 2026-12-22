/**
 * Change badges ("new" / "updated"): resolves the name-keyed badge index built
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
  ChangelogConfig,
  GraphQLSchema,
  Maybe,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import { loadChangelogModule, type ChangelogEntryLike } from "./loader.ts";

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
 * Resolves a structured badge index against a schema.
 *
 * Entries naming an entity absent from the schema (removed, renamed) are skipped.
 *
 * @param index - The badges by type name, and by member name within each type
 * @param schema - The current schema
 * @returns The badges by schema object
 */
export const resolveChangeBadges = (
  index: ChangeBadgeIndex,
  schema: GraphQLSchema,
): Map<object, ChangeBadge> => {
  const badges = new Map<object, ChangeBadge>();
  for (const [typeName, badge] of index.types) {
    const type = schema.getType(typeName);
    if (type) {
      badges.set(type, badge);
    }
  }
  for (const [typeName, members] of index.members) {
    for (const [memberName, badge] of members) {
      const member = findMember(schema, typeName, memberName);
      if (member !== undefined) {
        badges.set(member, badge);
      }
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

/** Options of {@link loadChangeBadges}. */
interface LoadChangeBadgesOptions {
  /** The changelog configuration, the badges are off unless `badges` is `true`. */
  config: Maybe<ChangelogConfig>;
  /** The loaded changelog entries, `undefined` when unavailable. */
  entries: ChangelogEntryLike[] | undefined;
  /** The current schema. */
  schema: GraphQLSchema;
}

/**
 * Builds the change badge lookup of the latest schema version.
 *
 * Never throws: when the changelog package or the structured changes are
 * unavailable, a warning is logged and no badges are shown. Unavailable
 * entries are silent, the cause is already logged when they are loaded.
 *
 * @param options - The changelog configuration, entries and schema
 * @returns The lookup, or `undefined` when there is no badge to show
 *
 * @internal
 */
export const loadChangeBadges = async ({
  config,
  entries,
  schema,
}: LoadChangeBadgesOptions): Promise<ChangeBadgeLookup | undefined> => {
  if (config?.badges !== true || entries === undefined) {
    return undefined;
  }
  try {
    if (
      entries.some((entry) => {
        return entry.changes.length > 0;
      }) &&
      !hasStructuredChanges(entries)
    ) {
      log(
        "The change badges are not shown: the changelog entries have no changePath and category. They were recorded before change paths existed, or the diff module does not report them. Run `gqlmd changelog update` after the next schema change to record an entry that does.",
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
