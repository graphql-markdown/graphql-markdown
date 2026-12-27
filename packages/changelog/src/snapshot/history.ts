/**
 * The history of the snapshot entries, which follow each other through their
 * `parents`: after a merge of git branches, several entries have no follower.
 *
 * @module
 */

import type { SchemaChange, SchemaChangePath } from "@graphql-markdown/types";

/** Entry file names, each with the names of the entries it follows. */
export type SnapshotHistory = ReadonlyMap<string, readonly string[]>;

/** What another head recorded since it forked from a head. */
export interface RecordedSinceFork {
  /** The changes from the fork to the other head. */
  net: SchemaChange[];
  /** The changes of the entries of the head since the fork. */
  side: SchemaChange[];
}

/**
 * Finds the heads: the entries which no other of the given entries follows.
 *
 * @param history - The entries
 * @param names - The candidate entry names
 * @returns The heads, in the order of `names`
 */
export const findHeads = (
  history: SnapshotHistory,
  names: readonly string[],
): string[] => {
  const followed = new Set(
    names.flatMap((name) => {
      return history.get(name) ?? [];
    }),
  );
  return names.filter((name) => {
    return !followed.has(name);
  });
};

/**
 * Finds a circle in a history where every entry is followed by another one.
 *
 * @param history - The entries
 * @param start - The entry to start from
 * @returns The entries of the circle
 */
export const findCycle = (
  history: SnapshotHistory,
  start: string,
): string[] => {
  const path: string[] = [];
  let name: string | undefined = start;
  while (name !== undefined && !path.includes(name)) {
    path.push(name);
    name = history.get(name)?.[0];
  }
  return name === undefined ? path : path.slice(path.indexOf(name));
};

/**
 * Lists an entry and all the entries before it.
 *
 * @param history - The entries
 * @param name - The entry name
 * @returns The names
 */
const ancestorsOf = (history: SnapshotHistory, name: string): Set<string> => {
  const found = new Set([name]);
  // A set is also iterated over the names added during the loop.
  for (const current of found) {
    for (const parent of history.get(current) ?? []) {
      found.add(parent);
    }
  }
  return found;
};

/**
 * Finds where two entries forked.
 *
 * @param history - The entries
 * @param head - The entry
 * @param other - The other entry
 * @returns The nearest common ancestor, when there is one, and the entries of
 *   `head` since then
 */
export const findFork = (
  history: SnapshotHistory,
  head: string,
  other: string,
): { fork: string | undefined; side: string[] } => {
  const own = ancestorsOf(history, head);
  const others = ancestorsOf(history, other);
  const common = [...own].filter((name) => {
    return others.has(name);
  });
  const older = new Set(
    common.flatMap((name) => {
      return history.get(name) ?? [];
    }),
  );
  return {
    fork: common.find((name) => {
      return !older.has(name);
    }),
    side: [...own].filter((name) => {
      return !others.has(name);
    }),
  };
};

/**
 * Gets the names leading to the changed item, from the type or directive down.
 *
 * @param path - The path of a change
 * @returns The names
 */
const pathNames = (path: SchemaChangePath): string[] => {
  const { type, directive, member, argument } = path as Partial<
    Record<"argument" | "directive" | "member" | "type", string>
  >;
  const root = directive === undefined ? type : `@${directive}`;
  return [root ?? path.kind, member, argument].filter((name) => {
    return name !== undefined;
  });
};

/**
 * Identifies a change by its message and path.
 *
 * @param change - The change
 * @returns The key
 */
const changeKey = ({ message, changePath }: SchemaChange): string => {
  return JSON.stringify([message, changePath && pathNames(changePath)]);
};

/**
 * Tells whether two changes are about the same item, or one about a member of
 * the other. Changes without path are compared by message.
 *
 * @param a - The first change
 * @param b - The second change
 * @returns `true` when they touch the same item
 */
const touches = (a: SchemaChange, b: SchemaChange): boolean => {
  if (a.changePath === undefined || b.changePath === undefined) {
    return a.message === b.message;
  }
  const first = pathNames(a.changePath);
  const second = pathNames(b.changePath);
  return first.every((name, index) => {
    return index >= second.length || second[index] === name;
  });
};

/**
 * Keeps the changes of the heads which are in no entry yet. A change of a head
 * is already recorded when another head has it since their fork, and no entry
 * of the head touched the item since then.
 *
 * @param heads - For each head, its changes up to the current schema and what
 *   the other heads recorded
 * @returns The remaining changes, without duplicates
 */
export const remainingChanges = (
  heads: { changes: SchemaChange[]; recorded: RecordedSinceFork[] }[],
): SchemaChange[] => {
  const remaining = new Map<string, SchemaChange>();
  for (const { changes, recorded } of heads) {
    const others = recorded.map(({ net, side }) => {
      return { netKeys: new Set(net.map(changeKey)), side };
    });
    for (const change of changes) {
      const key = changeKey(change);
      const isRecorded = others.some(({ netKeys, side }) => {
        return (
          netKeys.has(key) &&
          !side.some((own) => {
            return touches(change, own);
          })
        );
      });
      if (!isRecorded) {
        remaining.set(key, change);
      }
    }
  }
  return [...remaining.values()];
};
