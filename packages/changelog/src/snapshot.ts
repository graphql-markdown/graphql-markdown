/**
 * Snapshot source for the changelog: history kept as one JSON file per
 * entry in a committed directory, for schemas without git history (remote
 * URLs, introspection).
 *
 * Each entry file (`<iso-date>-<hash>.json`) holds the changes and the full
 * SDL of that schema version. The newest entry is the baseline of the next
 * {@link updateSnapshot} call, so there is no shared "latest" file and
 * branches do not conflict. Reading entries never loads the SDL: the changes
 * are stored in the file, so builds stay read-only and reproducible. At most
 * {@link MAX_SNAPSHOT_ENTRIES} entries are read (the newest win), and the
 * stored SDL is only retained for the baseline diff of {@link updateSnapshot}.
 *
 * @module
 */

import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

import {
  compareSchemas as defaultCompareSchemas,
  printSchemaReference,
  writeReferenceAtomically,
} from "@graphql-markdown/diff";
import { log, LogLevel } from "@graphql-markdown/logger";
import type { DiffModule, GraphQLSchema } from "@graphql-markdown/types";

import { compareCodeUnits } from "./compare.ts";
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

/**
 * Maximum number of snapshot entries read from the directory, the same bound
 * as the git source (`MAX_CHANGELOG_ENTRIES`). Beyond it the newest entries
 * win and a log line reports the truncation.
 */
export const MAX_SNAPSHOT_ENTRIES: number = 100;

/**
 * Maximum size in bytes (1 MiB) of a snapshot entry file read from the
 * directory. A committed directory is untrusted input: larger files are
 * skipped with a warning instead of being loaded into memory.
 */
export const MAX_SNAPSHOT_FILE_BYTES: number = 1_048_576;

/** Name of the lock file serializing {@link updateSnapshot} writers. */
const UPDATE_LOCK_FILE_NAME = ".update.lock";

/**
 * Age in milliseconds (60 s) after which an update lock is considered stale
 * (left by a crashed process) and is replaced.
 */
const STALE_LOCK_MS: number = 60_000;

/** Length of the SDL hash prefix used in snapshot file names. */
const SNAPSHOT_HASH_LENGTH: number = 12;

/**
 * A parsed snapshot entry file, with its file name. The SDL is optional: it
 * is only retained when the caller needs it (the baseline diff of
 * {@link updateSnapshot}); metadata-only reads drop it so the potentially
 * large SDL strings stay out of memory.
 */
interface SnapshotFile extends Omit<SnapshotEntryFile, "sdl"> {
  /** The file name (without directory), also used as the entry ref. */
  fileName: string;
  /** The stored SDL, only present when `includeSdl` was set. */
  sdl?: string;
}

/** The result of reading a snapshot directory. */
interface SnapshotReadResult {
  /** The parsed entries, newest first. */
  files: SnapshotFile[];
  /** Whether entries beyond `maxEntries` were left unread. */
  truncated: boolean;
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
 * Options of {@link readSnapshotFiles}.
 */
interface ReadSnapshotFilesOptions {
  /**
   * Maximum number of entries to read, newest win. Defaults to
   * {@link MAX_SNAPSHOT_ENTRIES}.
   */
  maxEntries?: number;
  /**
   * Whether to retain the stored SDL of each entry. Defaults to `true`;
   * metadata-only readers (rendering) pass `false`.
   */
  includeSdl?: boolean;
}

/**
 * Reads and validates one snapshot entry file.
 *
 * @param dir - The snapshot directory
 * @param fileName - The entry file name
 * @param includeSdl - Whether to retain the stored SDL
 * @returns A promise resolving to the parsed entry file
 * @throws Error if the file is unreadable, not JSON, or has an unexpected shape
 */
const readBoundedFile = async (filePath: string): Promise<string> => {
  const handle = await open(filePath, "r");
  try {
    const stats = await handle.stat();
    if (!stats.isFile()) {
      throw new Error("not a regular file");
    }
    if (stats.size > MAX_SNAPSHOT_FILE_BYTES) {
      throw new Error(`file larger than ${MAX_SNAPSHOT_FILE_BYTES} bytes`);
    }
    const buffer = Buffer.alloc(MAX_SNAPSHOT_FILE_BYTES + 1);
    const { bytesRead } = await handle.read(
      buffer,
      0,
      MAX_SNAPSHOT_FILE_BYTES + 1,
      0,
    );
    if (bytesRead > MAX_SNAPSHOT_FILE_BYTES) {
      throw new Error(`file larger than ${MAX_SNAPSHOT_FILE_BYTES} bytes`);
    }
    return buffer.toString("utf8", 0, bytesRead);
  } finally {
    await handle.close();
  }
};

const readSnapshotFile = async (
  dir: string,
  fileName: string,
  includeSdl: boolean,
): Promise<SnapshotFile> => {
  const filePath = join(dir, fileName);
  const parsed: unknown = JSON.parse(await readBoundedFile(filePath));
  if (!isSnapshotEntryFile(parsed)) {
    throw new Error("unexpected entry shape");
  }
  const file: SnapshotFile = {
    date: parsed.date,
    changes: parsed.changes,
    fileName,
  };
  if (includeSdl) {
    file.sdl = parsed.sdl;
  }
  return file;
};

/**
 * Orders snapshot files by entry date, ties by file name (deterministic).
 *
 * @param a - The first file
 * @param b - The second file
 * @returns The sort comparison result
 */
const compareSnapshotFiles = (a: SnapshotFile, b: SnapshotFile): number => {
  const byDate = compareEntryDates(a.date, b.date);
  return byDate !== 0 ? byDate : compareCodeUnits(a.fileName, b.fileName);
};

/**
 * Tells whether any of the named entries is a plain file, without reading it.
 *
 * @param dir - The snapshot directory
 * @param names - The candidate entry file names
 * @returns A promise resolving to `true` when a plain file exists
 */
const hasPlainFile = async (dir: string, names: string[]): Promise<boolean> => {
  for (const name of names) {
    try {
      if ((await stat(join(dir, name))).isFile()) {
        return true;
      }
    } catch {
      // Unreadable entries do not count.
    }
  }
  return false;
};

/**
 * Reads and parses the newest snapshot entry files of a directory, newest
 * first. Unreadable or malformed files are skipped with a warning.
 *
 * Only the newest `maxEntries` valid entry files are kept: {@link updateSnapshot}
 * names files `<iso-date>-<hash>.json` with a fixed-width UTC date, so file
 * name order is chronological and files are read newest name first until the
 * cap is filled; unreadable or malformed files do not count toward the cap.
 * The kept files are then ordered by their parsed date,
 * because entry dates can mix ISO formats (UTC offsets, `Z`, date-only),
 * which lexicographic order misorders across time zones. Ties keep the
 * deterministic file-name order.
 *
 * @param dir - The snapshot directory
 * @param options - The read options (entry cap, SDL retention)
 * @returns A promise resolving to the parsed entries and whether the read
 *   was truncated at `maxEntries`
 */
const readSnapshotFiles = async (
  dir: string,
  options: ReadSnapshotFilesOptions = {},
): Promise<SnapshotReadResult> => {
  const maxEntries = options.maxEntries ?? MAX_SNAPSHOT_ENTRIES;
  const includeSdl = options.includeSdl ?? true;
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    // A missing directory simply means no history yet.
    return { files: [], truncated: false };
  }
  const entryNames = names
    .filter((fileName) => {
      return fileName.endsWith(".json");
    })
    // code-unit order is the chronological contract for
    // fixed-width ISO-date file names; localeCompare would reorder them.
    .sort(compareCodeUnits);
  const files: SnapshotFile[] = [];
  let truncated = false;
  // Newest names first; the cap is applied after validation so skipped
  // (malformed or foreign) files never consume a slot. Once the cap is
  // reached the remaining files are not parsed: `truncated` is set when any
  // remaining `.json` name is a plain file.
  const newestFirst = [...entryNames].reverse();
  for (const [index, fileName] of newestFirst.entries()) {
    if (files.length >= maxEntries) {
      truncated = await hasPlainFile(dir, newestFirst.slice(index));
      break;
    }
    try {
      files.push(await readSnapshotFile(dir, fileName, includeSdl));
    } catch (error: unknown) {
      log(
        `The snapshot entry "${fileName}" could not be read (${error instanceof Error ? error.message : String(error)}). It is skipped.`,
        LogLevel.warn,
      );
    }
  }
  return {
    files: files.toSorted(compareSnapshotFiles),
    truncated,
  };
};

/**
 * Reads the changelog entries from a snapshot directory, newest first, capped
 * at `maxEntries` (the newest entries win). Only the entry metadata (date,
 * changes) is retained: the stored SDL is not needed for rendering.
 *
 * @param dir - The snapshot directory (`changelog.file`)
 * @param maxEntries - The maximum number of entries to read, defaulting to
 *   {@link MAX_SNAPSHOT_ENTRIES}
 * @returns A promise resolving to the entries
 */
export const readSnapshotEntries = async (
  dir: string,
  maxEntries: number = MAX_SNAPSHOT_ENTRIES,
): Promise<ChangelogEntry[]> => {
  const { files, truncated } = await readSnapshotFiles(dir, {
    maxEntries,
    includeSdl: false,
  });
  if (truncated) {
    log(
      `The changelog history is truncated to the newest ${maxEntries} entries.`,
      LogLevel.info,
    );
  }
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
 * Creates a unique lock token, so a holder can recognize its own lock file.
 *
 * @returns The token written into the lock file
 */
const createLockToken = (): string => {
  return `${process.pid}-${randomUUID()}`;
};

/**
 * Creates the lock file exclusively, holding the owner token.
 *
 * @param lockPath - The lock file path
 * @param token - The owner token
 * @returns A promise resolving to `true` when created, `false` when it exists
 */
const tryCreateLock = async (
  lockPath: string,
  token: string,
): Promise<boolean> => {
  try {
    await writeFile(lockPath, token, { flag: "wx" });
    return true;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return false;
    }
    throw error;
  }
};

/**
 * Tells whether the lock file is older than {@link STALE_LOCK_MS}. A lock
 * that vanished (stat fails) is not stale: the caller retries the creation.
 *
 * @param lockPath - The lock file path
 * @returns A promise resolving to `true` when the lock is stale
 */
const isLockStale = async (lockPath: string): Promise<boolean> => {
  try {
    const { mtimeMs } = await stat(lockPath);
    return Date.now() - mtimeMs > STALE_LOCK_MS;
  } catch {
    return false;
  }
};

/**
 * Takes over a stale lock by renaming it to a unique name: the rename
 * succeeds for only one contender, so a lock freshly created by another
 * updater is never removed by a slower one.
 *
 * @param lockPath - The lock file path
 * @param token - The owner token, reused for the unique stale name
 * @returns A promise resolving once the stale lock is moved away and removed
 */
const removeStaleLock = async (
  lockPath: string,
  token: string,
): Promise<void> => {
  const stalePath = `${lockPath}.stale-${token}`;
  try {
    await rename(lockPath, stalePath);
  } catch {
    // Another contender already moved it away.
    return;
  }
  await rm(stalePath, { force: true });
};

/**
 * Takes the update lock of a snapshot directory by creating
 * `<dir>/.update.lock` exclusively with a unique owner token. A lock older
 * than {@link STALE_LOCK_MS} is renamed away and the creation retried once.
 *
 * @param dir - The snapshot directory
 * @returns A promise resolving to the lock file path and the owner token
 * @throws Error if another update holds a fresh lock
 */
const acquireUpdateLock = async (
  dir: string,
): Promise<{ lockPath: string; token: string }> => {
  await mkdir(dir, { recursive: true });
  const lockPath = join(dir, UPDATE_LOCK_FILE_NAME);
  const token = createLockToken();
  if (await tryCreateLock(lockPath, token)) {
    return { lockPath, token };
  }
  if (await isLockStale(lockPath)) {
    await removeStaleLock(lockPath, token);
  }
  // Retry once: the lock was taken over, or it vanished between the calls.
  if (await tryCreateLock(lockPath, token)) {
    return { lockPath, token };
  }
  throw new Error(
    `Another changelog update is running (lock file "${UPDATE_LOCK_FILE_NAME}" in the snapshot directory). If no update is running, remove the lock file and retry.`,
  );
};

/**
 * Removes the lock file only when it still holds the owner token, so a lock
 * taken over by another updater is never deleted.
 *
 * @param lockPath - The lock file path
 * @param token - The owner token
 * @returns A promise resolving once released
 */
const releaseUpdateLock = async (
  lockPath: string,
  token: string,
): Promise<void> => {
  try {
    if ((await readFile(lockPath, "utf8")) === token) {
      await rm(lockPath, { force: true });
    }
  } catch {
    // The lock is gone already.
  }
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
 * Two failure-soft behaviors keep repeated updates working:
 *
 * - An unloadable newest entry (e.g. SDL with applied directives but no
 *   definitions, from programmatic schemas or transforms) does not block the
 *   update: a warning is logged and the baseline falls back to an empty
 *   schema, so all changes are reported as additions. This mirrors the
 *   `warnUnloadableReference` pattern of `@graphql-markdown/diff` for
 *   poisoned reference files.
 * - When the diff is empty and a baseline exists, no file is written (no
 *   "No changes." entries piling up) and a no-op result identifying the
 *   existing newest entry is returned. The first entry is always written,
 *   even when its diff against the empty schema is empty.
 *
 * @param schema - The current schema
 * @param dir - The snapshot directory (`changelog.file`)
 * @param diffModule - The configured diff module, when any; defaults to the
 *   plain `@graphql-markdown/diff` comparison
 * @param options - Options forwarded to the comparison (the `changelog.diff`
 *   module options)
 * @returns A promise resolving to the written entry, or to the no-op result
 *   when nothing changed since the newest entry
 */
const updateSnapshotLocked = async (
  schema: GraphQLSchema,
  dir: string,
  diffModule?: DiffModule | null,
  options?: Record<string, unknown>,
): Promise<ChangelogEntry> => {
  const compare = resolveCompare(diffModule);
  // Only the newest entry is the baseline of the next update, and it is the
  // only file whose SDL is needed.
  const { files } = await readSnapshotFiles(dir, {
    maxEntries: 1,
    includeSdl: true,
  });
  const newest = files.at(0);

  let oldSchema: GraphQLSchema;
  if (newest === undefined) {
    oldSchema = emptySchema();
  } else {
    try {
      const sdl = newest.sdl;
      if (sdl === undefined) {
        // `includeSdl: true` guarantees the SDL is retained; a missing one
        // is treated as unloadable, like any other loading failure.
        throw new Error("the entry SDL was not read");
      }
      oldSchema = await loadSchemaFromSdl(sdl);
    } catch (error: unknown) {
      // Fail open toward an empty baseline: a poisoned stored SDL must never
      // block all future updates (same pattern as the diff package's
      // warnUnloadableReference). The file name is a basename already, so no
      // absolute path is disclosed.
      log(
        `The newest snapshot entry "${newest.fileName}" could not be loaded (${error instanceof Error ? error.message : String(error)}). The update continues against an empty baseline, so all changes are reported as additions. Fix or remove the file to restore diffing against the previous schema.`,
        LogLevel.warn,
      );
      oldSchema = emptySchema();
    }
  }

  const changes = await compare(oldSchema, schema, options);
  if (changes.length === 0 && newest !== undefined) {
    // No-op: the schema is unchanged since the newest entry. Skip the write
    // and return a no-op result identifying the existing newest entry.
    return {
      ref: newest.fileName.replace(/\.json$/, ""),
      date: newest.date,
      label: dateOnly(newest.date),
      changes: [],
    };
  }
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

/**
 * Records a new snapshot entry while holding the directory's update lock, so
 * concurrent updates are serialized (see {@link updateSnapshotLocked}).
 *
 * @param schema - The current schema
 * @param dir - The snapshot directory (`changelog.file`)
 * @param diffModule - The configured diff module, when any
 * @param options - Options forwarded to the comparison
 * @returns A promise resolving to the written entry, or to the no-op result
 * @throws Error if another update is running
 */
export const updateSnapshot = async (
  schema: GraphQLSchema,
  dir: string,
  diffModule?: DiffModule | null,
  options?: Record<string, unknown>,
): Promise<ChangelogEntry> => {
  const { lockPath, token } = await acquireUpdateLock(dir);
  try {
    // Refresh the lock age at the start of the write phase.
    const now = new Date();
    await utimes(lockPath, now, now).catch(() => {
      return undefined;
    });
    return await updateSnapshotLocked(schema, dir, diffModule, options);
  } finally {
    await releaseUpdateLock(lockPath, token);
  }
};
