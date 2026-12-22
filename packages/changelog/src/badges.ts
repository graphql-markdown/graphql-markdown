/**
 * Index of the "new" and "updated" badges of the latest schema version
 * (the newest entry, or the latest release).
 *
 * @module
 */

import type {
  ChangeBadge,
  ChangeBadgeIndex,
  ChangelogBadgesSettings,
  SchemaChangeCategory,
  SchemaChangePath,
} from "@graphql-markdown/types";

import type { ChangelogEntry } from "./types.ts";

/**
 * Categories counted as a change of the entity; descriptions and deprecations
 * are ignored. "removed" is counted because a removed member marks its parent
 * type as updated (see {@link foldEntry}).
 */
const BADGE_CATEGORIES: ReadonlySet<SchemaChangeCategory> = new Set([
  "added",
  "changed",
  "removed",
]);

/** Operation applied to an entity by a change. */
type BadgeOperation = "added" | "changed" | "removed";

/** The operations applied to one entity over the badge window. */
interface EntityHistory {
  /** The first operation of the window. */
  first: BadgeOperation;
  /** The last operation of the window. */
  last: BadgeOperation;
  /** The number of entries of the window that apply an operation. */
  count: number;
  /** Whether the first operation is the addition of the `initial` entry. */
  fromStart: boolean;
}

/** Why the badge window is empty or fell back to the newest entry. */
export type BadgeWindowReason =
  /** The latest release has no changelog entry, hence no schema change. */
  | "empty-release"
  /** No entry has any change, or the newest one is the `initial` entry. */
  | "no-changes"
  /** `latest: "release"` but no git tag is reachable (or no release info). */
  | "no-release";

/** Options of {@link selectBadgeWindow}. */
export interface BadgeWindowOptions extends ChangelogBadgesSettings {
  /** The newest tag reachable from HEAD (git source), when any. */
  latestRelease?: string;
}

/** The entries the badges are built from. */
export interface BadgeWindow {
  /** The window entries, newest first. */
  entries: ChangelogEntry[];
  /** Set when the window is empty, or when it fell back to the newest entry. */
  reason?: BadgeWindowReason;
}

/** Default badge settings: the newest entry with changes. */
const DEFAULT_BADGE_SETTINGS: BadgeWindowOptions = { latest: "entry" };

/**
 * The newest entry with at least one change, as a window.
 *
 * @param entries - The changelog entries, newest first
 * @param reason - The reason to report when the fallback is in use
 * @returns The window of that single entry, empty when there is none
 */
const newestEntryWindow = (
  entries: readonly ChangelogEntry[],
  reason?: BadgeWindowReason,
): BadgeWindow => {
  const newest = entries.find((entry) => {
    return entry.changes.length > 0;
  });
  if (newest === undefined) {
    return { entries: [], reason: reason ?? "no-changes" };
  }
  return { entries: [newest], ...(reason === undefined ? {} : { reason }) };
};

/**
 * Selects the entries the badges are built from: the single source of truth
 * for the badge window.
 *
 * - `latest: "entry"`: the newest entry with changes.
 * - `latest: "release"`: the entries of the newest tag reachable from HEAD
 *   (`latestRelease`, even when no entry carries it: the window is then
 *   empty), plus, with `includeUnreleased`, the entries after that tag
 *   (those without a release, including the "Unreleased" entry). Entries of
 *   older releases are never included. Without a reachable tag, the window
 *   falls back to the newest entry and reports `no-release`.
 *
 * @param entries - The changelog entries, newest first
 * @param options - The badge settings and the latest release
 * @returns The window entries (newest first) and the reason when empty or
 *   fallen back
 */
export const selectBadgeWindow = (
  entries: readonly ChangelogEntry[],
  options: BadgeWindowOptions = DEFAULT_BADGE_SETTINGS,
): BadgeWindow => {
  if (options.latest !== "release") {
    return newestEntryWindow(entries);
  }
  const { latestRelease, includeUnreleased = false } = options;
  if (latestRelease === undefined) {
    return newestEntryWindow(entries, "no-release");
  }
  const window = entries.filter((entry) => {
    return (
      entry.release === latestRelease ||
      (includeUnreleased && entry.release === undefined)
    );
  });
  return window.length > 0
    ? { entries: window }
    : { entries: window, reason: "empty-release" };
};

/**
 * The entries the badges actually come from: the window entries that have
 * changes and are not the `initial` entry (diffed against an empty schema, it
 * yields no badge). The changelog page marks exactly these entries.
 *
 * @param entries - The changelog entries, newest first
 * @param options - The badge settings and the latest release
 * @returns The covered entries (same objects as `entries`), newest first
 */
export const selectBadgedEntries = (
  entries: readonly ChangelogEntry[],
  options: BadgeWindowOptions = DEFAULT_BADGE_SETTINGS,
): ChangelogEntry[] => {
  return selectBadgeWindow(entries, options).entries.filter((entry) => {
    return entry.changes.length > 0 && entry.initial !== true;
  });
};

/**
 * Net operation of an entity within one entry, whatever the order of the
 * changes: an addition wins over a removal, which wins over a change.
 *
 * @param operations - The operations the entry applies to the entity
 * @returns The net operation
 */
const netOperation = (
  operations: ReadonlySet<BadgeOperation>,
): BadgeOperation => {
  if (operations.has("added")) {
    return "added";
  }
  return operations.has("removed") ? "removed" : "changed";
};

/**
 * Appends the net operation of an entry to an entity history.
 *
 * @param histories - The histories by entity name
 * @param name - The entity name
 * @param operation - The net operation of the entry
 * @param initial - Whether the entry is the `initial` one
 */
const recordOperation = (
  histories: Map<string, EntityHistory>,
  name: string,
  operation: BadgeOperation,
  initial: boolean,
): void => {
  const history = histories.get(name);
  if (history === undefined) {
    histories.set(name, {
      first: operation,
      last: operation,
      count: 1,
      fromStart: initial,
    });
  } else {
    history.last = operation;
    history.count += 1;
  }
};

/**
 * Collects an operation of the entry being folded.
 *
 * @param operations - The operations of the entry, by entity name
 * @param name - The entity name
 * @param operation - The operation
 */
const collectOperation = (
  operations: Map<string, Set<BadgeOperation>>,
  name: string,
  operation: BadgeOperation,
): void => {
  const set = operations.get(name) ?? new Set<BadgeOperation>();
  set.add(operation);
  operations.set(name, set);
};

/** The histories of the entities over the window. */
interface WindowHistories {
  /** Type histories by type name. */
  types: Map<string, EntityHistory>;
  /** Member histories by type name, then member name. */
  members: Map<string, Map<string, EntityHistory>>;
  /** Types with any change to themselves, a member or an argument. */
  touched: Set<string>;
}

/** The operations of one entry, by entity. */
interface EntryOperations {
  /** Operations by type name. */
  typeOps: Map<string, Set<BadgeOperation>>;
  /** Operations by type name, then member name. */
  memberOps: Map<string, Map<string, Set<BadgeOperation>>>;
  /** Types with any change to themselves, a member or an argument. */
  touched: Set<string>;
}

/**
 * Adds one change to the operations of its entry. Paths other than a type, a
 * member or an argument (directives, the schema definition) have no badge.
 *
 * @param operations - The accumulator
 * @param path - The change path
 * @param operation - The operation of the change
 * @param initial - Whether the entry is the `initial` one
 */
const addOperation = (
  operations: EntryOperations,
  path: SchemaChangePath,
  operation: BadgeOperation,
  initial: boolean,
): void => {
  if (path.kind === "type") {
    collectOperation(operations.typeOps, path.type, operation);
  } else if (path.kind === "member" || path.kind === "argument") {
    const byMember =
      operations.memberOps.get(path.type) ??
      new Map<string, Set<BadgeOperation>>();
    collectOperation(
      byMember,
      path.member,
      path.kind === "argument" && !initial ? "changed" : operation,
    );
    operations.memberOps.set(path.type, byMember);
  } else {
    return;
  }
  if (!initial) {
    operations.touched.add(path.type);
  }
};

/**
 * Collects the operations of one entry. Uncategorized changes have no badge.
 *
 * @param entry - The changelog entry
 * @returns The operations of the entry, by entity
 */
const collectEntryOperations = (entry: ChangelogEntry): EntryOperations => {
  const initial = entry.initial === true;
  const operations: EntryOperations = {
    typeOps: new Map(),
    memberOps: new Map(),
    touched: new Set(),
  };
  for (const { changePath: path, category } of entry.changes) {
    if (
      path === undefined ||
      category === undefined ||
      !BADGE_CATEGORIES.has(category)
    ) {
      continue;
    }
    // The initial entry is diffed against an empty schema: all is an addition.
    const operation = initial ? "added" : (category as BadgeOperation);
    addOperation(operations, path, operation, initial);
  }
  return operations;
};

/**
 * Folds the changes of one entry into the histories.
 *
 * @param histories - The accumulator
 * @param entry - The changelog entry
 */
const foldEntry = (histories: WindowHistories, entry: ChangelogEntry): void => {
  const initial = entry.initial === true;
  const { typeOps, memberOps, touched } = collectEntryOperations(entry);
  for (const type of touched) {
    histories.touched.add(type);
  }
  for (const [name, operations] of typeOps) {
    recordOperation(histories.types, name, netOperation(operations), initial);
  }
  for (const [type, byMember] of memberOps) {
    const target =
      histories.members.get(type) ?? new Map<string, EntityHistory>();
    for (const [name, operations] of byMember) {
      recordOperation(target, name, netOperation(operations), initial);
    }
    histories.members.set(type, target);
  }
};

/**
 * Whether the entity existed before the window: its first operation is not
 * an addition, or that addition is the one of the `initial` entry.
 *
 * @param history - The entity history
 * @returns `true` when the entity is not new in the window
 */
const existedBefore = (history: EntityHistory): boolean => {
  return history.first !== "added" || history.fromStart;
};

/**
 * Whether the window changed the entity: an entity that only has the
 * addition of the `initial` entry is unchanged.
 *
 * @param history - The entity history
 * @returns `true` when a later entry touched the entity
 */
const changedInWindow = (history: EntityHistory): boolean => {
  return !history.fromStart || history.count > 1;
};

/**
 * The type badges of the histories.
 *
 * @param histories - The histories of the window
 * @returns The badges by type name, and the names of the new types
 */
const buildTypeBadges = (
  histories: WindowHistories,
): { types: Map<string, ChangeBadge>; newTypes: Set<string> } => {
  const types = new Map<string, ChangeBadge>();
  const newTypes = new Set<string>();
  const typeNames = new Set([...histories.types.keys(), ...histories.touched]);
  for (const type of typeNames) {
    const history = histories.types.get(type);
    if (history?.last === "removed") {
      continue;
    }
    if (history === undefined || existedBefore(history)) {
      if (
        histories.touched.has(type) ||
        (history !== undefined && changedInWindow(history))
      ) {
        types.set(type, "updated");
      }
    } else {
      newTypes.add(type);
      types.set(type, "new");
    }
  }
  return { types, newTypes };
};

/**
 * The member badges of the histories, for the types that are badged and not
 * new.
 *
 * @param histories - The histories of the window
 * @param types - The type badges
 * @param newTypes - The names of the new types
 * @returns The badges by type name, then member name
 */
const buildMemberBadges = (
  histories: WindowHistories,
  types: ReadonlyMap<string, ChangeBadge>,
  newTypes: ReadonlySet<string>,
): Map<string, Map<string, ChangeBadge>> => {
  const members = new Map<string, Map<string, ChangeBadge>>();
  for (const [type, byMember] of histories.members) {
    if (newTypes.has(type) || !types.has(type)) {
      continue;
    }
    for (const [member, history] of byMember) {
      if (history.last === "removed" || !changedInWindow(history)) {
        continue;
      }
      const badges = members.get(type) ?? new Map<string, ChangeBadge>();
      badges.set(member, existedBefore(history) ? "updated" : "new");
      members.set(type, badges);
    }
  }
  return members;
};

/**
 * Folds the entries of a badge window, oldest to newest, into a badge index.
 *
 * An entity existed before the window when its first operation is not
 * `added`, and exists after it when its last operation is not `removed`.
 *
 * - Not before and after: "new" (add, remove, add included).
 * - Before and after, with any change: "updated".
 * - Removed at the end: no badge (no page).
 * - A change of a member (including its arguments and its removal) marks its
 *   type "updated"; a new type suppresses the badges of its members.
 * - The `initial` entry (diffed against an empty schema) counts as the
 *   state the window starts from: its entities get a badge only when a later
 *   entry of the window changes them.
 * - Changes without a `changePath` and a `category` are ignored.
 *
 * @param window - The window, as returned by {@link selectBadgeWindow}
 * @returns The badges by type and by member, empty when there is none
 */
export const buildBadgeIndexFromWindow = (
  window: BadgeWindow,
): ChangeBadgeIndex => {
  const histories: WindowHistories = {
    types: new Map(),
    members: new Map(),
    touched: new Set(),
  };
  for (const entry of window.entries.toReversed()) {
    foldEntry(histories, entry);
  }
  const { types, newTypes } = buildTypeBadges(histories);
  return { types, members: buildMemberBadges(histories, types, newTypes) };
};

/**
 * Builds the badge index of the window selected by the options.
 *
 * @param entries - The changelog entries, newest first
 * @param options - The badge settings and the latest release; defaults to
 *   `{ latest: "entry" }`, the newest entry with changes
 * @returns The badges by type and by member, empty when there is none
 * @see {@link selectBadgeWindow} for the window, {@link buildBadgeIndexFromWindow} for the fold
 */
export const buildChangeBadgeIndex = (
  entries: readonly ChangelogEntry[],
  options: BadgeWindowOptions = DEFAULT_BADGE_SETTINGS,
): ChangeBadgeIndex => {
  return buildBadgeIndexFromWindow(selectBadgeWindow(entries, options));
};
