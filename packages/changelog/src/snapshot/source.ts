/**
 * Snapshot source for the changelog: history kept as one JSON file per
 * entry in a committed directory, for schemas without git history (remote
 * URLs, introspection).
 *
 * Each entry file (`<iso-date>-<hash>.json`) holds the changes and the full
 * SDL of that schema version, and names the entries it follows. The entries
 * which none follows are the baseline of the next {@link updateSnapshot} call:
 * there is no shared "latest" file, so branches do not conflict, and after a
 * merge the next update records only what no entry has yet. Reading entries never loads the SDL: the changes
 * are stored in the file, so builds stay read-only and reproducible. At most
 * {@link MAX_SNAPSHOT_ENTRIES} entries are read (the newest win), and the
 * stored SDL is only retained for the baseline diff of {@link updateSnapshot}.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import {
  compareSchemas as defaultCompareSchemas,
  printSchemaReference,
} from "@graphql-markdown/diff";
import { log, LogLevel } from "@graphql-markdown/logger";
import type {
  ChangelogDiffModule,
  GraphQLSchema,
} from "@graphql-markdown/types";
import { writeFileAtomically } from "@graphql-markdown/utils";
import { compareCodeUnits } from "../compare.ts";
import { loadSchemaFromSdl } from "../schema/loader.ts";
import {
  nothingWritten,
  snapshotDirError,
  type UnopenedEntry,
} from "./errors.ts";
import { withSnapshotLock } from "./lock.ts";
import { dateOnly } from "../entry/dates.ts";
import { isSchemaChange } from "../entry/validation.ts";
import type {
  ChangelogEntry,
  CompareSchemasFn,
  SnapshotEntryFile,
} from "../types.ts";
import {
  MAX_SNAPSHOT_FILE_BYTES,
  type SnapshotFile,
  isSnapshotEntryFile,
  compareSnapshotFiles,
  listEntryNames,
  errorMessage,
  type ByteLimits,
  readEntry,
  assertHistoryOpened,
  MAX_SNAPSHOT_TOTAL_BYTES,
  SNAPSHOT_HASH_LENGTH,
} from "./entry-files.ts";
import {
  openEntry,
  findBaseline,
  type Compare,
  diffHeads,
  nextEntryDate,
} from "./baseline.ts";

export {
  MAX_SNAPSHOT_FILE_BYTES,
  MAX_SNAPSHOT_TOTAL_BYTES,
} from "./entry-files.ts";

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
 * Number of bytes (256 MiB) of unparseable or foreign files a docs build
 * reads and skips before it stops, which bounds its time. It is separate from
 * {@link MAX_SNAPSHOT_TOTAL_BYTES} so skipped files do not use up the room of
 * valid entries. The remaining total is still checked before a file is parsed,
 * so close to that limit a broken file that does not fit ends the read.
 */
export const MAX_SNAPSHOT_SKIPPED_BYTES: number = 268_435_456;

/** Why older entries were left unread. */
type Truncation = "bytes" | "entries" | "skipped";

/** The result of reading a snapshot directory. */
interface SnapshotReadResult {
  /** The parsed entries, newest first. */
  files: SnapshotFile[];
  /** Set when older entries were left unread, with the limit reached. */
  truncated: Truncation | undefined;
}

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
  /**
   * Maximum total size of the kept entries. Unbounded by default, so an
   * update always reaches its baseline.
   */
  maxTotalBytes?: number;
  /** Number of skipped bytes after which the read stops. Unbounded by default. */
  maxSkippedBytes?: number;
}

/**
 * Tells whether any of the named entries is a plain file (a symbolic link is
 * not one), without reading it.
 *
 * @param dir - The snapshot directory
 * @param names - The candidate entry file names
 * @returns A promise resolving to `true` when a plain file exists
 */
const hasPlainFile = async (dir: string, names: string[]): Promise<boolean> => {
  for (const name of names) {
    try {
      if ((await lstat(join(dir, name))).isFile()) {
        return true;
      }
    } catch {
      // Unreadable entries do not count.
    }
  }
  return false;
};

/**
 * Gets the initial byte limits of a directory read.
 *
 * @param options - The read options
 * @returns The limits, unbounded when not set
 */
const byteLimits = (options: ReadSnapshotFilesOptions): ByteLimits => {
  return {
    total: options.maxTotalBytes ?? Number.POSITIVE_INFINITY,
    skipped: options.maxSkippedBytes ?? Number.POSITIVE_INFINITY,
  };
};

/**
 * Adds the result of an entry read to the kept entries.
 *
 * @param files - The kept entries, updated
 * @param fileName - The entry file name
 * @param file - The entry, its filesystem error, or nothing when it is unusable
 * @returns The entry which could not be opened, when it is the case
 */
const keepEntry = (
  files: SnapshotFile[],
  fileName: string,
  file: NodeJS.ErrnoException | SnapshotFile | undefined,
): UnopenedEntry | undefined => {
  if (file instanceof Error) {
    return { fileName, cause: file };
  }
  if (file !== undefined) {
    files.push(file);
  }
  return undefined;
};

/**
 * Reads and parses the newest snapshot entry files of a directory, newest
 * first. Unreadable or malformed files are skipped with a warning, unless no
 * entry is left and one could not be opened: the history is then unknown.
 *
 * Only the newest `maxEntries` valid entry files are kept: {@link updateSnapshot}
 * names files `<iso-date>-<hash>.json` with a fixed-width UTC date, so file
 * name order is chronological and files are read newest name first until the
 * cap is filled; unreadable or malformed files do not count toward the cap nor
 * `maxTotalBytes`, their bytes count toward `maxSkippedBytes`.
 * The kept files are then ordered by their parsed date,
 * because entry dates can mix ISO formats (UTC offsets, `Z`, date-only),
 * which lexicographic order misorders across time zones. Ties keep the
 * deterministic file-name order.
 *
 * @param dir - The snapshot directory
 * @param options - The read options (entry cap, SDL retention, byte limit)
 * @returns A promise resolving to the parsed entries and, when older entries
 *   were left unread, the limit reached
 * @throws Error if the directory cannot be read, or none of its entries
 *   because of a filesystem error
 */
const readSnapshotFiles = async (
  dir: string,
  options: ReadSnapshotFilesOptions = {},
): Promise<SnapshotReadResult> => {
  const maxEntries = options.maxEntries ?? MAX_SNAPSHOT_ENTRIES;
  const includeSdl = options.includeSdl ?? true;
  const limits = byteLimits(options);
  const names = await listEntryNames(dir);
  const files: SnapshotFile[] = [];
  let truncated: Truncation | undefined;
  let unopened: UnopenedEntry | undefined;
  // The cap is applied after validation so skipped (malformed or foreign)
  // files never consume a slot. Once it is reached the remaining files are
  // not parsed: `truncated` is set when any remaining name is a plain file.
  for (const [index, fileName] of names.entries()) {
    if (files.length >= maxEntries) {
      if (await hasPlainFile(dir, names.slice(index))) {
        truncated = "entries";
      }
      break;
    }
    if (limits.skipped < 0) {
      truncated = "skipped";
      break;
    }
    const file = await readEntry(dir, fileName, includeSdl, limits);
    if (file === "bytes") {
      truncated = "bytes";
      break;
    }
    unopened = keepEntry(files, fileName, file) ?? unopened;
  }
  assertHistoryOpened(files.length, unopened);
  return { files: files.toSorted(compareSnapshotFiles), truncated };
};

/**
 * Reads the changelog entries from a snapshot directory, newest first, capped
 * at `maxEntries` and {@link MAX_SNAPSHOT_TOTAL_BYTES} (the newest entries
 * win). Only the entry metadata (date,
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
    maxTotalBytes: MAX_SNAPSHOT_TOTAL_BYTES,
    maxSkippedBytes: MAX_SNAPSHOT_SKIPPED_BYTES,
  });
  if (truncated !== undefined) {
    const reason = {
      entries: "",
      bytes: `: reading older ones would exceed the ${MAX_SNAPSHOT_TOTAL_BYTES} bytes read limit`,
      skipped: `: more than ${MAX_SNAPSHOT_SKIPPED_BYTES} bytes of unreadable files were skipped`,
    }[truncated];
    const count = truncated === "entries" ? maxEntries : files.length;
    log(
      `The changelog history is truncated to the newest ${count} entries${reason}.`,
      LogLevel.info,
    );
  }
  return files.map((file) => {
    return {
      ref: file.fileName.replace(/\.json$/, ""),
      date: file.date,
      label: dateOnly(file.date),
      changes: file.changes,
      ...(file.initial === true ? { initial: true } : {}),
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
  diffModule: ChangelogDiffModule | null | undefined,
): CompareSchemasFn => {
  return diffModule?.compareSchemas ?? defaultCompareSchemas;
};

/**
 * Checks that an entry about to be written can be read back and used as a
 * baseline, with the same code as the reader.
 *
 * @param content - The file content
 * @param sdl - The SDL of the entry
 * @throws Error if the changes have an unexpected shape, or if the SDL cannot
 *   be loaded
 */
const assertReadableEntry = async (
  content: string,
  sdl: string,
): Promise<void> => {
  const parsed = JSON.parse(content) as SnapshotEntryFile;
  if (!isSnapshotEntryFile(parsed)) {
    const invalid = (parsed as SnapshotEntryFile).changes.findIndex(
      (change) => {
        return !isSchemaChange(change);
      },
    );
    throw new Error(
      `The diff module (\`changelog.diff\`) reported changes that cannot be read back: change ${invalid + 1} needs a string message, a criticality level, and, when set, a known category and a complete changePath. Nothing was written.`,
    );
  }
  try {
    await loadSchemaFromSdl(sdl);
  } catch (error: unknown) {
    throw new Error(
      `The SDL of this schema cannot be loaded again (${errorMessage(error)}), so it could not be the baseline of the next update. Nothing was written.`,
      { cause: error },
    );
  }
};

/**
 * Serializes an entry file. Its other properties are plain strings and
 * booleans, so only the changes of the diff module can make this fail.
 *
 * @param entryFile - The entry
 * @returns The file content
 * @throws Error if the changes cannot be written as JSON, or if the entry is
 *   too long to fit in a string
 */
const serializeEntry = (entryFile: SnapshotEntryFile): string => {
  try {
    return JSON.stringify(entryFile, null, 2);
  } catch (error: unknown) {
    const reason = errorMessage(error);
    // V8's message for a string over its length limit, far above ours.
    throw new Error(
      reason === "Invalid string length"
        ? `The new snapshot entry is far over the ${MAX_SNAPSHOT_FILE_BYTES} bytes limit of a snapshot entry file. Nothing was written. Use the git changelog source instead: it needs the schema as an SDL file committed to the repository.`
        : `The diff module (\`changelog.diff\`) reported changes that cannot be written as JSON (${reason}). Nothing was written.`,
      { cause: error },
    );
  }
};

/**
 * Writes a new entry file, unless it could not be read back.
 *
 * @param dir - The snapshot directory
 * @param sdl - The SDL of the current schema
 * @param changes - The changes since the baseline
 * @param followed - The entries it follows, none for the first entry
 * @param checkDir - See {@link updateSnapshot}
 * @returns A promise resolving to the written entry
 * @throws Error if the file would exceed {@link MAX_SNAPSHOT_FILE_BYTES}, or
 *   see {@link assertReadableEntry}
 */
const writeEntry = async (
  dir: string,
  sdl: string,
  changes: SnapshotEntryFile["changes"],
  followed: SnapshotFile[],
  checkDir?: CheckSnapshotDir,
): Promise<ChangelogEntry> => {
  const date = nextEntryDate(followed);
  const initial = followed.length === 0;
  const hash = createHash("sha256")
    .update(sdl)
    .digest("hex")
    .slice(0, SNAPSHOT_HASH_LENGTH);
  const fileName = `${sanitizeFileDate(date)}-${hash}.json`;
  const entryFile: SnapshotEntryFile = {
    date,
    changes,
    ...(initial ? { initial } : {}),
    parents: followed
      .map((entry) => {
        return entry.fileName;
      })
      .sort(compareCodeUnits),
    sdl,
  };
  const content = serializeEntry(entryFile);
  const size = Buffer.byteLength(content, "utf8");
  if (size > MAX_SNAPSHOT_FILE_BYTES) {
    throw new Error(
      `The new snapshot entry would be ${size} bytes (SDL: ${Buffer.byteLength(sdl, "utf8")} bytes, changes: ${changes.length}), over the ${MAX_SNAPSHOT_FILE_BYTES} bytes limit of a snapshot entry file. Nothing was written. Use the git changelog source instead: it needs the schema as an SDL file committed to the repository.`,
    );
  }
  await assertReadableEntry(content, sdl);
  // Last step before the write: the diff module has run since the first check.
  await checkDir?.();
  await writeFileAtomically(join(dir, fileName), content).catch(
    (error: unknown) => {
      // Atomic: a failed write leaves no entry.
      throw nothingWritten(snapshotDirError(dir, "written", error));
    },
  );
  return {
    ref: fileName.replace(/\.json$/, ""),
    date,
    label: dateOnly(date),
    changes,
    ...(initial ? { initial } : {}),
  };
};

/** Check of the snapshot directory, rejecting when it may not be used. */
type CheckSnapshotDir = () => Promise<unknown>;

/**
 * Checks that the diff module returned a list of changes.
 *
 * @param changes - The result of the comparison
 * @throws Error if the result is not an array
 */
const assertChangeList = (changes: unknown): void => {
  if (!Array.isArray(changes)) {
    throw new Error(
      "The diff module (`changelog.diff`) reported changes that cannot be read back: its result is not a list of changes. Nothing was written.",
    );
  }
};

/**
 * Records a new snapshot entry: diffs the current schema against the newest
 * existing entry (or against an empty schema for the first entry), and
 * writes a new entry file holding the changes and the full SDL of the
 * current schema. After a merge of branches, several entries are newest: only
 * the changes which none of them has are recorded, and the new entry follows
 * them all.
 *
 * Meant to be called by an explicit command (e.g. `gqlmd changelog update`),
 * never during a docs build, so CI builds stay read-only.
 *
 * When the diff is empty and a baseline exists, no file is written (no
 * "No changes." entries piling up) and a no-op result identifying the
 * existing newest entry is returned. The first entry is always written, even
 * when its diff against the empty schema is empty.
 *
 * @param schema - The current schema
 * @param dir - The snapshot directory (`changelog.file`)
 * @param diffModule - The configured diff module, when any; defaults to the
 *   plain `@graphql-markdown/diff` comparison
 * @param options - Options forwarded to the comparison (the `changelog.diff`
 *   module options)
 * @returns A promise resolving to the written entry, or to the no-op result
 *   when nothing changed since the newest entry
 * @throws Error if an entry needed as baseline cannot be read, if the SDL of
 *   the baseline entry cannot be loaded, or if the entry to write is larger
 *   than {@link MAX_SNAPSHOT_FILE_BYTES}
 */
const updateSnapshotLocked = async (
  schema: GraphQLSchema,
  dir: string,
  diffModule?: ChangelogDiffModule | null,
  options?: Record<string, unknown>,
  checkDir?: CheckSnapshotDir,
): Promise<ChangelogEntry> => {
  const comparison = resolveCompare(diffModule);
  const compare: Compare = async (oldSchema, newSchema) => {
    const result = await comparison(oldSchema, newSchema, options);
    assertChangeList(result);
    return result;
  };
  const baseline = await findBaseline(dir);
  const entries: SnapshotFile[] = [];
  for (const name of baseline.heads) {
    entries.push(await openEntry(dir, name));
  }

  const changes = await diffHeads(dir, baseline, entries, schema, compare);
  const newest = entries.toSorted(compareSnapshotFiles).at(0);
  if (changes.length === 0 && newest !== undefined) {
    // No-op: nothing is missing from the history. Skip the write and return a
    // no-op result identifying the existing newest entry.
    return {
      ref: newest.fileName.replace(/\.json$/, ""),
      date: newest.date,
      label: dateOnly(newest.date),
      changes: [],
    };
  }
  return writeEntry(
    dir,
    printSchemaReference(schema),
    changes,
    entries,
    checkDir,
  );
};

/**
 * Records a new snapshot entry while holding the directory's update lock, so
 * concurrent updates are serialized (see {@link updateSnapshotLocked}).
 *
 * @param schema - The current schema
 * @param dir - The snapshot directory (`changelog.file`)
 * @param diffModule - The configured diff module, when any
 * @param options - Options forwarded to the comparison
 * @param checkDir - Rejects when `dir` may not be used. Called before anything
 *   is read or created in it, and again just before the entry is written
 * @returns A promise resolving to the written entry, or to the no-op result
 * @throws Error if `checkDir` rejects, if the directory exists but cannot be
 *   read, if another update is running, if the newest entry cannot be
 *   used as baseline, or if the entry to write is larger than
 *   {@link MAX_SNAPSHOT_FILE_BYTES}
 */
export const updateSnapshot = async (
  schema: GraphQLSchema,
  dir: string,
  diffModule?: ChangelogDiffModule | null,
  options?: Record<string, unknown>,
  checkDir?: CheckSnapshotDir,
): Promise<ChangelogEntry> => {
  await checkDir?.();
  // Before the lock, whose own failure on such a directory says nothing useful.
  await listEntryNames(dir).catch((error: unknown) => {
    throw nothingWritten(error as Error);
  });
  return withSnapshotLock(dir, async () => {
    return updateSnapshotLocked(schema, dir, diffModule, options, checkDir);
  });
};
