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

/** Categories counted as a change of the entity; descriptions and deprecations are ignored. */
const BADGE_CATEGORIES: ReadonlySet<SchemaChangeCategory> = new Set([
  "added",
  "changed",
  "removed",
]);

/** Separator between a type name and a member name in an index key. */
const MEMBER_SEPARATOR = ".";

/**
 * Types and members touched by the changes of one entry.
 */
interface TouchedEntities {
  /** Types added by the entry. */
  newTypes: Set<string>;
  /** Members (`Type.member`) added by the entry. */
  newMembers: Set<string>;
  /** Types with any change to themselves or to a member. */
  updatedTypes: Set<string>;
  /** Members (`Type.member`) changed, or whose argument changed. */
  updatedMembers: Set<string>;
}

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
  switch (path.kind) {
    case "type":
      // A removed type has no page, hence no badge.
      if (category === "added") {
        touched.newTypes.add(path.type);
      } else if (category === "changed") {
        touched.updatedTypes.add(path.type);
      }
      return;
    case "member": {
      touched.updatedTypes.add(path.type);
      const key = `${path.type}${MEMBER_SEPARATOR}${path.member}`;
      if (category === "added") {
        touched.newMembers.add(key);
      } else if (category === "changed") {
        touched.updatedMembers.add(key);
      }
      // A removed member has no page: only its type is updated.
      return;
    }
    case "argument":
      touched.updatedTypes.add(path.type);
      touched.updatedMembers.add(
        `${path.type}${MEMBER_SEPARATOR}${path.member}`,
      );
      return;
    default:
      // Directive definitions and the schema definition have no badge.
      return;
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
 * @returns The badges by `"Type"` or `"Type.member"` key, empty when there is none
 */
export const buildChangeBadgeIndex = (
  entries: readonly ChangelogEntry[],
): ChangeBadgeIndex => {
  const index = new Map<string, ChangeBadge>();
  const latest = entries.findIndex((entry) => {
    return entry.changes.length > 0;
  });
  if (latest === -1 || latest === entries.length - 1) {
    return index;
  }

  const touched: TouchedEntities = {
    newTypes: new Set(),
    newMembers: new Set(),
    updatedTypes: new Set(),
    updatedMembers: new Set(),
  };
  for (const change of entries[latest].changes) {
    recordChange(touched, change);
  }

  const typeOf = (key: string): string => {
    return key.slice(0, key.indexOf(MEMBER_SEPARATOR));
  };
  for (const key of touched.updatedMembers) {
    index.set(key, "updated");
  }
  for (const key of touched.newMembers) {
    index.set(key, "new");
  }
  for (const type of touched.updatedTypes) {
    index.set(type, "updated");
  }
  for (const type of touched.newTypes) {
    index.set(type, "new");
  }
  // A new type suppresses the badges of its members.
  for (const key of [...index.keys()]) {
    if (key.includes(MEMBER_SEPARATOR) && touched.newTypes.has(typeOf(key))) {
      index.delete(key);
    }
  }
  return index;
};
