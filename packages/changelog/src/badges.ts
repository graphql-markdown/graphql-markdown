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

/** The operations of one entry, by entity name. */
interface EntryOperations {
  /** Operations by type name. */
  types: Map<string, Set<BadgeOperation>>;
  /** Operations by type name, then member name. */
  members: Map<string, Map<string, Set<BadgeOperation>>>;
}

/**
 * The operation a change applies, when it has a badge category.
 *
 * @param category - The category of the change
 * @param initial - Whether the entry is the `initial` one
 * @returns The operation, `undefined` for descriptions, deprecations, etc.
 */
const operationOf = (
  category: SchemaChangeCategory | undefined,
  initial: boolean,
): BadgeOperation | undefined => {
  if (category === undefined || !BADGE_CATEGORIES.has(category)) {
    return undefined;
  }
  // The initial entry is diffed against an empty schema: all is an addition.
  return initial ? "added" : (category as BadgeOperation);
};

/**
 * Collects the operation of a change on its type or member. An argument change
 * counts as a change of its member, unless it comes from the `initial` entry.
 *
 * @param operations - The operations of the entry
 * @param path - The path of the change
 * @param operation - The operation of the change
 * @param initial - Whether the entry is the `initial` one
 * @returns The type name, `undefined` when the path kind (directive, schema)
 *   has no badge
 */
const collectChange = (
  operations: EntryOperations,
  path: SchemaChangePath,
  operation: BadgeOperation,
  initial: boolean,
): string | undefined => {
  if (path.kind === "type") {
    collectOperation(operations.types, path.type, operation);
    return path.type;
  }
  if (path.kind !== "member" && path.kind !== "argument") {
    return undefined;
  }
  const byMember =
    operations.members.get(path.type) ?? new Map<string, Set<BadgeOperation>>();
  const memberOperation =
    path.kind === "argument" && !initial ? "changed" : operation;
  collectOperation(byMember, path.member, memberOperation);
  operations.members.set(path.type, byMember);
  return path.type;
};

/**
 * Appends the net operations of an entry to the histories.
 *
 * @param histories - The accumulator
 * @param operations - The operations of the entry
 * @param initial - Whether the entry is the `initial` one
 */
const recordEntry = (
  histories: WindowHistories,
  operations: EntryOperations,
  initial: boolean,
): void => {
  for (const [name, typeOps] of operations.types) {
    recordOperation(histories.types, name, netOperation(typeOps), initial);
  }
  for (const [type, byMember] of operations.members) {
    const target =
      histories.members.get(type) ?? new Map<string, EntityHistory>();
    for (const [name, memberOps] of byMember) {
      recordOperation(target, name, netOperation(memberOps), initial);
    }
    histories.members.set(type, target);
  }
};

/**
 * Folds the changes of one entry into the histories. Directive definitions,
 * the schema definition and uncategorized changes have no badge.
 *
 * @param histories - The accumulator
 * @param entry - The entry
 */
const foldEntry = (histories: WindowHistories, entry: ChangelogEntry): void => {
  const initial = entry.initial === true;
  const operations: EntryOperations = { types: new Map(), members: new Map() };
  for (const { changePath: path, category } of entry.changes) {
    const operation = operationOf(category, initial);
    if (path === undefined || operation === undefined) {
      continue;
    }
    const type = collectChange(operations, path, operation, initial);
    if (type !== undefined && !initial) {
      histories.touched.add(type);
    }
  }
  recordEntry(histories, operations, initial);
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
 * The badge of a type, from its history and whether it was touched.
 *
 * @param history - The type history, if the type has its own changes
 * @param touched - Whether the type or one of its members changed
 * @returns The badge, `undefined` when the type has none (removed, unchanged)
 */
const typeBadge = (
  history: EntityHistory | undefined,
  touched: boolean,
): ChangeBadge | undefined => {
  if (history?.last === "removed") {
    return undefined;
  }
  if (history !== undefined && !existedBefore(history)) {
    return "new";
  }
  const changed = history !== undefined && changedInWindow(history);
  return touched || changed ? "updated" : undefined;
};

/**
 * The badge of a member, from its history.
 *
 * @param history - The member history
 * @returns The badge, `undefined` when removed or unchanged
 */
const memberBadge = (history: EntityHistory): ChangeBadge | undefined => {
  if (history.last === "removed" || !changedInWindow(history)) {
    return undefined;
  }
  return existedBefore(history) ? "updated" : "new";
};

/**
 * Resolves the badges of the types.
 *
 * @param histories - The histories of the window
 * @returns The badges by type name
 */
const resolveTypeBadges = (
  histories: WindowHistories,
): Map<string, ChangeBadge> => {
  const types = new Map<string, ChangeBadge>();
  const names = new Set([...histories.types.keys(), ...histories.touched]);
  for (const name of names) {
    const badge = typeBadge(
      histories.types.get(name),
      histories.touched.has(name),
    );
    if (badge !== undefined) {
      types.set(name, badge);
    }
  }
  return types;
};

/**
 * Resolves the badges of the members of the types having a badge, except the
 * new types (all their members are new).
 *
 * @param histories - The histories of the window
 * @param types - The badges of the types
 * @returns The badges by type name, then member name
 */
const resolveMemberBadges = (
  histories: WindowHistories,
  types: ReadonlyMap<string, ChangeBadge>,
): Map<string, Map<string, ChangeBadge>> => {
  const members = new Map<string, Map<string, ChangeBadge>>();
  for (const [type, byMember] of histories.members) {
    if (types.get(type) !== "updated") {
      continue;
    }
    const badges = new Map<string, ChangeBadge>();
    for (const [member, history] of byMember) {
      const badge = memberBadge(history);
      if (badge !== undefined) {
        badges.set(member, badge);
      }
    }
    if (badges.size > 0) {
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
  const types = resolveTypeBadges(histories);
  return { types, members: resolveMemberBadges(histories, types) };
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
