/**
 * Index of the "new" and "updated" badges of the latest schema version.
 *
 * @module
 */

import type {
  ChangeBadge,
  ChangeBadgeIndex,
  SchemaChange,
  SchemaChangeCategory,
} from "@graphql-markdown/types";

import type { ChangelogEntry } from "./types.ts";

/**
 * Categories counted as a change of the entity; descriptions and deprecations
 * are ignored. "removed" is counted because a removed member marks its parent
 * type as updated (see {@link recordMemberChange}).
 */
const BADGE_CATEGORIES: ReadonlySet<SchemaChangeCategory> = new Set([
  "added",
  "changed",
  "removed",
]);

/** Member names by type name. */
type MembersByType = Map<string, Set<string>>;

/**
 * Types and members touched by the changes of one entry.
 */
interface TouchedEntities {
  /** Types added by the entry. */
  newTypes: Set<string>;
  /** Members added by the entry, by type. */
  newMembers: MembersByType;
  /** Types with any change to themselves or to a member. */
  updatedTypes: Set<string>;
  /** Members changed, or whose argument changed, by type. */
  updatedMembers: MembersByType;
}

/**
 * Adds a member to a per-type member collection.
 *
 * @param members - The collection
 * @param type - The type name
 * @param member - The member name
 */
const addMember = (
  members: MembersByType,
  type: string,
  member: string,
): void => {
  const names = members.get(type) ?? new Set<string>();
  names.add(member);
  members.set(type, names);
};

/**
 * Records a change of a type. A removed type has no page, hence no badge.
 *
 * @param touched - The accumulator
 * @param type - The type name
 * @param category - The change category
 */
const recordTypeChange = (
  touched: TouchedEntities,
  type: string,
  category: SchemaChangeCategory,
): void => {
  if (category === "added") {
    touched.newTypes.add(type);
  } else if (category === "changed") {
    touched.updatedTypes.add(type);
  }
};

/**
 * Records a change of a member. A removed member has no page: only its type
 * is updated.
 *
 * @param touched - The accumulator
 * @param type - The type name
 * @param member - The member name
 * @param category - The change category
 */
const recordMemberChange = (
  touched: TouchedEntities,
  type: string,
  member: string,
  category: SchemaChangeCategory,
): void => {
  touched.updatedTypes.add(type);
  if (category === "added") {
    addMember(touched.newMembers, type, member);
  } else if (category === "changed") {
    addMember(touched.updatedMembers, type, member);
  }
};

/**
 * Records the effect of one change on the touched entities.
 *
 * @param touched - The accumulator
 * @param change - The change to record
 */
const recordChange = (touched: TouchedEntities, change: SchemaChange): void => {
  const { changePath: path, category } = change;
  if (
    path === undefined ||
    category === undefined ||
    !BADGE_CATEGORIES.has(category)
  ) {
    return;
  }
  // Directive definitions and the schema definition have no badge.
  if (path.kind === "type") {
    recordTypeChange(touched, path.type, category);
  } else if (path.kind === "member") {
    recordMemberChange(touched, path.type, path.member, category);
  } else if (path.kind === "argument") {
    touched.updatedTypes.add(path.type);
    addMember(touched.updatedMembers, path.type, path.member);
  }
};

/**
 * Builds the badge index of the latest schema version from the changelog
 * entries (newest first).
 *
 * The latest version is the newest entry with at least one change. When it
 * is also the oldest entry, it was diffed against an empty schema: everything
 * is new, so no badge is built. Changes without a `changePath` and a
 * `category` (diff modules that do not provide them) are skipped.
 *
 * - A new type is "new" and suppresses the badges of its members.
 * - A new member is "new"; any change of a member (including its arguments
 *   and its removal) marks its type "updated"; a changed member or argument
 *   marks the member "updated".
 * - "new" wins over "updated".
 *
 * @param entries - The changelog entries, newest first
 * @returns The badges by type and by member, empty when there is none
 */
export const buildChangeBadgeIndex = (
  entries: readonly ChangelogEntry[],
): ChangeBadgeIndex => {
  const types = new Map<string, ChangeBadge>();
  const members = new Map<string, Map<string, ChangeBadge>>();
  const index: ChangeBadgeIndex = { types, members };
  const latest = entries.findIndex((entry) => {
    return entry.changes.length > 0;
  });
  if (latest === -1 || latest === entries.length - 1) {
    return index;
  }

  const touched: TouchedEntities = {
    newTypes: new Set(),
    newMembers: new Map(),
    updatedTypes: new Set(),
    updatedMembers: new Map(),
  };
  for (const change of entries[latest].changes) {
    recordChange(touched, change);
  }

  const setMembers = (source: MembersByType, badge: ChangeBadge): void => {
    for (const [type, names] of source) {
      const badges = members.get(type) ?? new Map<string, ChangeBadge>();
      for (const name of names) {
        badges.set(name, badge);
      }
      members.set(type, badges);
    }
  };
  setMembers(touched.updatedMembers, "updated");
  setMembers(touched.newMembers, "new");
  for (const type of touched.updatedTypes) {
    types.set(type, "updated");
  }
  for (const type of touched.newTypes) {
    types.set(type, "new");
    // A new type suppresses the badges of its members.
    members.delete(type);
  }
  return index;
};
