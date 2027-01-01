/**
 * Type guards for changelog data read back from untrusted storage.
 *
 * @module
 */

import { isSchemaChange } from "@graphql-markdown/diff";

import type { ChangelogEntry } from "../types.ts";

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
