/**
 * Snapshot source for the changelog: history kept as one JSON file per
 * entry in a committed directory, for schemas without git history (remote
 * URLs, introspection).
 *
 * Each entry file (`<iso-date>-<hash>.json`) holds the changes and the full
 * SDL of that schema version. The newest entry is the baseline of the next
 * {@link updateSnapshot} call, so there is no shared "latest" file and
 * branches do not conflict. Reading entries never loads the SDL: the changes
 * are stored in the file, so builds stay read-only and reproducible.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  compareSchemas as defaultCompareSchemas,
  printSchemaReference,
  writeReferenceAtomically,
} from "@graphql-markdown/diff";
import { log, LogLevel } from "@graphql-markdown/logger";
import type { DiffModule, GraphQLSchema } from "@graphql-markdown/types";

import { emptySchema, loadSchemaFromSdl } from "./schema-loader.ts";
import {
  compareEntryDates,
  dateOnly,
  isSchemaChange,
  isValidEntryDate,
  type ChangelogEntry,
  type CompareSchemasFn,
  type SnapshotEntryFile,
} from "./types.ts";

/**
 * Default snapshot directory, relative to the project root, when
 * `changelog.file` is not set.
 */
export const DEFAULT_SNAPSHOT_DIR: string = ".graphql-markdown/changelog";

/** Length of the SDL hash prefix used in snapshot file names. */
const SNAPSHOT_HASH_LENGTH: number = 12;

/** A parsed snapshot entry file, with its file name. */
interface SnapshotFile extends SnapshotEntryFile {
  /** The file name (without directory), also used as the entry ref. */
  fileName: string;
}

/**
 * Type guard for the parsed content of a snapshot entry file. A committed
 * directory is untrusted input: malformed files are skipped with a warning
 * rather than crashing the build. The date must be a valid entry date
 * (`YYYY-MM-DD` or ISO 8601) so a hostile date cannot inject content into
 * rendered headings, and every change must have the structural shape (string
 * message, criticality level) so the renderer never crashes on it.
 *
 * @param value - The parsed JSON value
 * @returns `true` when the value has the {@link SnapshotEntryFile} shape
 */
const isSnapshotEntryFile = (value: unknown): value is SnapshotEntryFile => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.date === "string" &&
    isValidEntryDate(candidate.date) &&
    typeof candidate.sdl === "string" &&
    Array.isArray(candidate.changes) &&
    candidate.changes.every(isSchemaChange)
  );
};

/**
 * Reads and parses every snapshot entry file of a directory, newest first.
 * Unreadable or malformed files are skipped with a warning.
 *
 * @param dir - The snapshot directory
 * @returns A promise resolving to the parsed entries, newest first
 */
const readSnapshotFiles = async (dir: string): Promise<SnapshotFile[]> => {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    // A missing directory simply means no history yet.
    return [];
  }
  const files: SnapshotFile[] = [];
  for (const fileName of names.sort()) {
    if (!fileName.endsWith(".json")) {
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(
        await readFile(join(dir, fileName), "utf8"),
      );
      if (!isSnapshotEntryFile(parsed)) {
        throw new Error("unexpected entry shape");
      }
      files.push({ ...parsed, fileName });
    } catch (error: unknown) {
      log(
        `The snapshot entry "${fileName}" could not be read (${error instanceof Error ? error.message : String(error)}). It is skipped.`,
        LogLevel.warn,
      );
    }
  }
  // Newest first by parsed timestamp: entry dates can mix ISO formats (UTC
  // offsets, `Z`, date-only), which lexicographic order misorders across time
  // zones. Ties keep the deterministic file-name order.
  return files.sort((a, b) => {
    const byDate = compareEntryDates(a.date, b.date);
    return byDate !== 0 ? byDate : a.fileName.localeCompare(b.fileName);
  });
};

/**
 * Reads the changelog entries from a snapshot directory, newest first.
 *
 * @param dir - The snapshot directory (`changelog.file`)
 * @returns A promise resolving to the entries
 */
export const readSnapshotEntries = async (
  dir: string,
): Promise<ChangelogEntry[]> => {
  const files = await readSnapshotFiles(dir);
  return files.map((file) => {
    return {
      ref: file.fileName.replace(/\.json$/, ""),
      date: file.date,
      label: dateOnly(file.date),
      changes: file.changes,
    };
  });
};

/**
 * Makes an ISO date filesystem-safe for a snapshot file name (colons are
 * illegal on Windows). The fixed-width fields keep lexicographic order
 * chronological.
 *
 * @param isoDate - The strict ISO 8601 date
 * @returns The sanitized date for use in a file name
 */
const sanitizeFileDate = (isoDate: string): string => {
  return isoDate.replaceAll(":", "-");
};

/**
 * Resolves the comparison function: the configured diff module's
 * `compareSchemas`, or the plain `@graphql-markdown/diff` comparison when
 * the module has none.
 *
 * @param diffModule - The configured diff module, when any
 * @returns The comparison function
 */
const resolveCompare = (
  diffModule: DiffModule | null | undefined,
): CompareSchemasFn => {
  return diffModule?.compareSchemas ?? defaultCompareSchemas;
};

/**
 * Records a new snapshot entry: diffs the current schema against the newest
 * existing entry (or against an empty schema for the first entry), and
 * writes a new entry file holding the changes and the full SDL of the
 * current schema. The newest entry is the baseline of the next update.
 *
 * Meant to be called by an explicit command (e.g. `gqlmd changelog update`),
 * never during a docs build, so CI builds stay read-only.
 *
 * @param schema - The current schema
 * @param dir - The snapshot directory (`changelog.file`)
 * @param diffModule - The configured diff module, when any; defaults to the
 *   plain `@graphql-markdown/diff` comparison
 * @param options - Options forwarded to the comparison (the `changelog.diff`
 *   module options)
 * @returns A promise resolving to the written entry
 * @throws Error when the newest existing entry cannot be loaded as a schema
 *   (corrupt snapshot): remove or fix the file and retry
 */
export const updateSnapshot = async (
  schema: GraphQLSchema,
  dir: string,
  diffModule?: DiffModule | null,
  options?: Record<string, unknown>,
): Promise<ChangelogEntry> => {
  const compare = resolveCompare(diffModule);
  const files = await readSnapshotFiles(dir);
  const newest = files.at(0);

  let oldSchema: GraphQLSchema;
  if (newest === undefined) {
    oldSchema = emptySchema();
  } else {
    try {
      oldSchema = await loadSchemaFromSdl(newest.sdl);
    } catch (error: unknown) {
      throw new Error(
        `The newest snapshot entry "${newest.fileName}" could not be loaded (${error instanceof Error ? error.message : String(error)}). Remove or fix the file, then retry the update.`,
        { cause: error },
      );
    }
  }

  const changes = await compare(oldSchema, schema, options);
  const sdl = printSchemaReference(schema);
  const date = new Date().toISOString();
  const hash = createHash("sha256")
    .update(sdl)
    .digest("hex")
    .slice(0, SNAPSHOT_HASH_LENGTH);
  const fileName = `${sanitizeFileDate(date)}-${hash}.json`;
  const entryFile: SnapshotEntryFile = { date, changes, sdl };
  await writeReferenceAtomically(
    join(dir, fileName),
    JSON.stringify(entryFile, null, 2),
  );
  return {
    ref: fileName.replace(/\.json$/, ""),
    date,
    label: dateOnly(date),
    changes,
  };
};
