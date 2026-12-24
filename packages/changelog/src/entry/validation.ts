/**
 * Type guards for changelog data read back from untrusted storage.
 *
 * @module
 */

import type {
  SchemaChange,
  SchemaChangeCategory,
  SchemaChangePath,
} from "@graphql-markdown/types";

import type { ChangelogEntry } from "../types.ts";

/** Every {@link SchemaChangeCategory} value; a missing one fails type checking. */
const CATEGORY_TABLE = {
  added: true,
  changed: true,
  deprecation: true,
  description: true,
  removed: true,
} satisfies Record<SchemaChangeCategory, true>;

const CHANGE_CATEGORIES: ReadonlySet<unknown> = new Set(
  Object.keys(CATEGORY_TABLE),
);

/**
 * Tells whether every listed key of a record is a non-empty string.
 *
 * @param record - The record to check
 * @param keys - The required keys
 * @returns `true` when all the keys hold a non-empty string
 */
const hasNames = (
  record: Record<string, unknown>,
  keys: readonly string[],
): boolean => {
  return keys.every((key) => {
    return typeof record[key] === "string" && record[key] !== "";
  });
};

/**
 * Required non-empty string keys of each {@link SchemaChangePath} kind; a
 * missing kind fails type checking.
 */
const PATH_KEY_TABLE = {
  type: ["type"],
  member: ["type", "member"],
  argument: ["type", "member", "argument"],
  directive: ["directive"],
  schema: [],
} satisfies Record<SchemaChangePath["kind"], readonly string[]>;

const PATH_KEYS: ReadonlyMap<unknown, readonly string[]> = new Map(
  Object.entries(PATH_KEY_TABLE),
);

/**
 * Type guard for a structural {@link SchemaChangePath}, as read back from
 * untrusted storage. Own properties are read by name only, so keys such as
 * `__proto__` never reach the result.
 *
 * @param value - The parsed JSON value
 * @returns `true` when the value has the {@link SchemaChangePath} shape
 */
const isSchemaChangePath = (value: unknown): value is SchemaChangePath => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const keys = PATH_KEYS.get(candidate.kind);
  if (keys === undefined || !hasNames(candidate, keys)) {
    return false;
  }
  // A directive path may also target one of its arguments.
  return (
    candidate.kind !== "directive" ||
    candidate.argument === undefined ||
    hasNames(candidate, ["argument"])
  );
};

/**
 * Type guard for a structural {@link SchemaChange}. Stored data (snapshot
 * files, cache files) is untrusted input: a change without a string message
 * or a criticality level would crash the renderer, so malformed changes are
 * rejected at read time instead.
 *
 * @param value - The parsed JSON value
 * @returns `true` when the value has the {@link SchemaChange} shape
 */
export const isSchemaChange = (value: unknown): value is SchemaChange => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.message !== "string") {
    return false;
  }
  if (
    candidate.changePath !== undefined &&
    !isSchemaChangePath(candidate.changePath)
  ) {
    return false;
  }
  if (
    candidate.category !== undefined &&
    !CHANGE_CATEGORIES.has(candidate.category)
  ) {
    return false;
  }
  const criticality = candidate.criticality as Record<string, unknown> | null;
  return (
    typeof criticality === "object" &&
    criticality !== null &&
    typeof criticality.level === "string"
  );
};

/**
 * Copies the listed string properties of a record, skipping the others.
 *
 * @param record - The source record
 * @param keys - The property names
 * @returns The copied properties
 */
const pickStrings = (
  record: object,
  keys: readonly string[],
): Record<string, string> => {
  const source = record as Record<string, unknown>;
  return Object.fromEntries(
    keys.flatMap((key) => {
      const value = source[key];
      return typeof value === "string" ? [[key, value]] : [];
    }),
  );
};

/**
 * Rebuilds a validated change from its known properties only, so unknown
 * properties of stored data are not kept in memory.
 *
 * @param change - A change accepted by {@link isSchemaChange}
 * @returns The change without unknown properties
 */
export const pickSchemaChange = (change: SchemaChange): SchemaChange => {
  const { changePath, category } = change;
  return {
    ...pickStrings(change, ["type", "message", "path"]),
    ...(changePath === undefined
      ? {}
      : {
          changePath: pickStrings(changePath, [
            "kind",
            ...PATH_KEY_TABLE[changePath.kind],
            ...(changePath.kind === "directive" ? ["argument"] : []),
          ]),
        }),
    ...(category === undefined ? {} : { category }),
    criticality: pickStrings(change.criticality, ["level", "reason"]),
  } as SchemaChange;
};

/**
 * Type guard for a {@link ChangelogEntry} read back from untrusted storage
 * (the git history cache). Entries with a missing ref/date or malformed
 * changes are skipped with a warning instead of crashing the render.
 *
 * @param value - The parsed JSON value
 * @returns `true` when the value has the {@link ChangelogEntry} shape
 */
export const isChangelogEntry = (value: unknown): value is ChangelogEntry => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.ref === "string" &&
    typeof candidate.date === "string" &&
    (candidate.label === undefined || typeof candidate.label === "string") &&
    (candidate.release === undefined ||
      typeof candidate.release === "string") &&
    (candidate.initial === undefined ||
      typeof candidate.initial === "boolean") &&
    Array.isArray(candidate.changes) &&
    candidate.changes.every(isSchemaChange)
  );
};
