/**
 * Type guards for changelog data read back from untrusted storage.
 *
 * @module
 */

import type { SchemaChange } from "@graphql-markdown/types";

import type { ChangelogEntry } from "../types.ts";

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
  const criticality = candidate.criticality as Record<string, unknown> | null;
  return (
    typeof criticality === "object" &&
    criticality !== null &&
    typeof criticality.level === "string"
  );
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
    Array.isArray(candidate.changes) &&
    candidate.changes.every(isSchemaChange)
  );
};
