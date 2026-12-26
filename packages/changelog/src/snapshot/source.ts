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

import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, stat, type FileHandle } from "node:fs/promises";
import { dirname, join } from "node:path";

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
import { emptySchema, loadSchemaFromSdl } from "../schema/loader.ts";
import {
  describeFailure,
  nothingWritten,
  snapshotDirError,
  unknownHistoryError,
  type UnopenedEntry,
} from "./errors.ts";
import { withSnapshotLock } from "./lock.ts";
import {
  compareEntryDates,
  dateOnly,
  isValidEntryDate,
} from "../entry/dates.ts";
import { isSchemaChange, pickSchemaChange } from "../entry/validation.ts";
import type {
  ChangelogEntry,
  CompareSchemasFn,
  SnapshotEntryFile,
} from "../types.ts";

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
 * Maximum size in bytes (64 MiB) of a snapshot entry file. An entry holds the
 * full SDL and every change, and the first one lists the whole schema as
 * additions: the file is usually 10 to 30 times the size of the schema, and
 * more for a schema with many short fields, arguments or enum values. A schema
 * under 1 MB normally fits. A committed directory is untrusted input: larger
 * files are not loaded into memory (rendering skips them with a warning,
 * {@link updateSnapshot} fails), and {@link updateSnapshot} never writes one.
 */
export const MAX_SNAPSHOT_FILE_BYTES: number = 67_108_864;

/**
 * Maximum total size (256 MiB) of the entries kept when rendering, newest
 * first: it bounds the memory of a docs
 * build, which can read up to {@link MAX_SNAPSHOT_ENTRIES} files.
 */
export const MAX_SNAPSHOT_TOTAL_BYTES: number = 268_435_456;

/**
 * Number of bytes (256 MiB) of unparseable or foreign files a docs build
 * reads and skips before it stops, which bounds its time. It is separate from
 * {@link MAX_SNAPSHOT_TOTAL_BYTES} so skipped files do not use up the room of
 * valid entries. The remaining total is still checked before a file is parsed,
 * so close to that limit a broken file that does not fit ends the read.
 */
export const MAX_SNAPSHOT_SKIPPED_BYTES: number = 268_435_456;

/** Length of the SDL hash prefix used in snapshot file names. */
const SNAPSHOT_HASH_LENGTH: number = 12;

/**
 * Name of an entry file written by {@link updateSnapshot}
 * (`<iso date>-<hash>.json`). Other files of the directory are foreign.
 */
const GENERATED_ENTRY_NAME: RegExp = new RegExp(
  String.raw`^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z-[\da-f]{${SNAPSHOT_HASH_LENGTH}}\.json$`,
);

/**
 * Flags opening an entry file without following a symbolic link. Windows has no
 * `O_NOFOLLOW` (it counts as 0 here): the identity check after the open covers
 * it.
 */
const ENTRY_OPEN_FLAGS: number = constants.O_RDONLY | constants.O_NOFOLLOW;

/**
 * Number of low bits of a device identifier compared between `lstat` and
 * `fstat`. On Windows with libuv 1.49 and 1.50 (Node.js 23.x, 24.0 and 24.1),
 * `lstat` reports the 64-bit volume serial number and `fstat` its lower 32 bits.
 */
const DEVICE_ID_BITS: number = 32;

/** Reading an entry file would exceed the total read limit. */
class SnapshotBudgetExceededError extends Error {
  constructor() {
    super(`more than ${MAX_SNAPSHOT_TOTAL_BYTES} bytes of entries`);
    this.name = "SnapshotBudgetExceededError";
  }
}

/** An entry file is a symbolic link, which is never followed. */
class SnapshotLinkError extends Error {
  constructor() {
    super("symbolic link");
    this.name = "SnapshotLinkError";
  }
}

/** Why older entries were left unread. */
type Truncation = "bytes" | "entries" | "skipped";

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
  /** Set when older entries were left unread, with the limit reached. */
  truncated: Truncation | undefined;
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
    (candidate.initial === undefined ||
      typeof candidate.initial === "boolean") &&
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
  /**
   * Maximum total size of the kept entries. Unbounded by default, so an
   * update always reaches its baseline.
   */
  maxTotalBytes?: number;
  /** Number of skipped bytes after which the read stops. Unbounded by default. */
  maxSkippedBytes?: number;
}

/**
 * Reads an open file until its end, and checks that it has the expected size.
 *
 * @param handle - The open file
 * @param size - The size reported by `stat`
 * @returns A promise resolving to the content
 * @throws Error if the file grew or shrank since the `stat`
 */
const readWholeFile = async (
  handle: FileHandle,
  size: number,
): Promise<string> => {
  // Sized from the file, not the limit, to avoid a large allocation per
  // entry. The extra byte detects a file that grew after the stat.
  const buffer = Buffer.alloc(size + 1);
  let length = 0;
  let bytesRead: number;
  do {
    ({ bytesRead } = await handle.read(
      buffer,
      length,
      buffer.length - length,
      length,
    ));
    length += bytesRead;
  } while (bytesRead > 0 && length < buffer.length);
  if (length !== size) {
    throw new Error("file changed while being read");
  }
  return buffer.toString("utf8", 0, length);
};

/**
 * Makes the device identifiers reported by `lstat` and `fstat` comparable, see
 * {@link DEVICE_ID_BITS}.
 *
 * @param dev - The device identifier
 * @returns The compared part of the identifier
 */
const normalizeDeviceId = (dev: bigint): bigint => {
  return BigInt.asUintN(DEVICE_ID_BITS, dev);
};

/**
 * Reads a snapshot entry file, never loading more than
 * {@link MAX_SNAPSHOT_FILE_BYTES}. A symbolic link is never opened: it can lead
 * anywhere on the machine.
 *
 * @param filePath - The entry file path
 * @param budget - The number of bytes still allowed by the total read limit
 * @returns A promise resolving to the file content and its size in bytes
 * @throws Error if the file is unreadable, a symbolic link, not a regular file,
 *   replaced while being opened, too large, or over the remaining budget
 */
const readBoundedFile = async (
  filePath: string,
  budget: number,
): Promise<{ content: string; size: number }> => {
  // `bigint` keeps the file identifiers exact.
  const entry = await lstat(filePath, { bigint: true });
  if (entry.isSymbolicLink()) {
    throw new SnapshotLinkError();
  }
  if (!entry.isFile()) {
    throw new Error("not a regular file");
  }
  const handle = await open(filePath, ENTRY_OPEN_FLAGS);
  try {
    const stats = await handle.stat({ bigint: true });
    if (
      normalizeDeviceId(stats.dev) !== normalizeDeviceId(entry.dev) ||
      stats.ino !== entry.ino
    ) {
      throw new Error("file changed while being read");
    }
    const size = Number(stats.size);
    if (size > MAX_SNAPSHOT_FILE_BYTES) {
      throw new Error(`file larger than ${MAX_SNAPSHOT_FILE_BYTES} bytes`);
    }
    if (size > budget) {
      throw new SnapshotBudgetExceededError();
    }
    return { content: await readWholeFile(handle, size), size };
  } finally {
    await handle.close();
  }
};

/**
 * Parses the content of an entry file. The message of the JSON parser quotes the
 * content, so it is replaced: a committed directory is untrusted input.
 *
 * @param content - The file content
 * @returns The parsed value
 * @throws Error if the content is not JSON
 */
const parseJson = (content: string): unknown => {
  try {
    return JSON.parse(content);
  } catch {
    throw new Error("invalid JSON");
  }
};

/**
 * Parses and validates the content of one snapshot entry file.
 *
 * @param content - The file content
 * @param fileName - The entry file name
 * @param includeSdl - Whether to retain the stored SDL
 * @returns The parsed entry file
 * @throws Error if the content is not JSON or has an unexpected shape
 */
const parseSnapshotFile = (
  content: string,
  fileName: string,
  includeSdl: boolean,
): SnapshotFile => {
  const parsed = parseJson(content);
  if (!isSnapshotEntryFile(parsed)) {
    throw new Error("unexpected entry shape");
  }
  const file: SnapshotFile = {
    date: parsed.date,
    changes: parsed.changes.map(pickSchemaChange),
    ...(parsed.initial === true ? { initial: true } : {}),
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
 * Tells whether a path which does not exist goes through a link leading
 * nowhere, which is not a folder still to be created.
 *
 * @param path - The path
 * @returns A promise resolving to `true` when a part of the path is such a link
 */
const hasBrokenLink = async (path: string): Promise<boolean> => {
  try {
    // The first part which exists, from the path up: anything but a link
    // leaves the rest to be created.
    return (
      (await lstat(path)).isSymbolicLink() &&
      (await stat(path).then(
        () => {
          return false;
        },
        () => {
          return true;
        },
      ))
    );
  } catch {
    const parent = dirname(path);
    return parent !== path && hasBrokenLink(parent);
  }
};

/**
 * Lists the entry file names of a snapshot directory, newest name first.
 *
 * @param dir - The snapshot directory
 * @returns A promise resolving to the names, empty when the directory is
 *   missing (no history yet)
 * @throws Error if the directory exists, or is behind a broken link, but cannot
 *   be listed: its history is unknown, which is not the same as empty
 */
const listEntryNames = async (dir: string): Promise<string[]> => {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error: unknown) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" && !(await hasBrokenLink(dir))) {
      return [];
    }
    throw snapshotDirError(dir, "read", error);
  }
  return (
    names
      .filter((fileName) => {
        return fileName.endsWith(".json");
      })
      // code-unit order is the chronological contract for
      // fixed-width ISO-date file names; localeCompare would reorder them.
      .sort(compareCodeUnits)
      .reverse()
  );
};

/**
 * Gets the message of a caught value.
 *
 * @param error - The caught value
 * @returns The message
 */
const errorMessage = (error: unknown): string => {
  return error instanceof Error ? error.message : String(error);
};

/**
 * Gets the way to recover from a newest entry which cannot serve as baseline.
 *
 * @param error - The failure
 * @returns What to do with the file
 */
const baselineAdvice = (error: unknown): string => {
  // Restoring a committed link from version control brings the link back.
  if (error instanceof SnapshotLinkError) {
    return "Replace the link with a copy of the file, or delete it so that the next update compares with the entry before it.";
  }
  const { code } = error as NodeJS.ErrnoException;
  // A file which cannot be opened may be fine: deleting it would lose it.
  return code === "EACCES" || code === "EPERM"
    ? "Restore the permissions of the file, then run the command again."
    : "Restore the file from version control, or delete it so that the next update compares with the entry before it.";
};

/**
 * Builds the error of an update whose newest entry cannot serve as baseline.
 *
 * @param fileName - The entry file name
 * @param step - What failed on the entry
 * @param error - The failure
 * @returns The error, with the way to recover
 */
const unusableBaselineError = (
  fileName: string,
  step: "loaded" | "read",
  error: unknown,
): Error => {
  return new Error(
    `The newest snapshot entry "${fileName}" could not be ${step} (${describeFailure(error) ?? errorMessage(error)}), so it cannot be used as the baseline of the update. Nothing was written. ${baselineAdvice(error)}`,
    { cause: error },
  );
};

/**
 * Logs that an entry file is skipped.
 *
 * @param fileName - The entry file name
 * @param error - The read failure
 */
const warnSkippedEntry = (fileName: string, error: unknown): void => {
  log(
    `The snapshot entry "${fileName}" could not be read (${describeFailure(error) ?? errorMessage(error)}). It is skipped.`,
    LogLevel.warn,
  );
};

/** The bytes a directory read can still keep, and still skip. */
interface ByteLimits {
  total: number;
  skipped: number;
}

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
 * Reads one entry of a directory, counting its size against the limit of kept
 * or of skipped files.
 *
 * @param dir - The snapshot directory
 * @param fileName - The entry file name
 * @param includeSdl - Whether to retain the stored SDL
 * @param limits - The remaining byte limits, updated by the read
 * @returns A promise resolving to the entry, `"bytes"` when it does not fit in
 *   the total limit, or when it is skipped: the filesystem error if it could
 *   not be opened or read, `undefined` if its content is unusable
 */
const readEntry = async (
  dir: string,
  fileName: string,
  includeSdl: boolean,
  limits: ByteLimits,
): Promise<NodeJS.ErrnoException | SnapshotFile | "bytes" | undefined> => {
  let bytes = 0;
  try {
    const { content, size } = await readBoundedFile(
      join(dir, fileName),
      limits.total,
    );
    bytes = size;
    const file = parseSnapshotFile(content, fileName, includeSdl);
    limits.total -= size;
    return file;
  } catch (error: unknown) {
    if (error instanceof SnapshotBudgetExceededError) {
      return "bytes";
    }
    limits.skipped -= bytes;
    warnSkippedEntry(fileName, error);
    return describeFailure(error) === undefined
      ? undefined
      : (error as NodeJS.ErrnoException);
  }
};

/**
 * Rejects a history of which no entry is usable and one could not be opened:
 * it is unknown, not empty.
 *
 * @param usable - The number of entries which could be used
 * @param unopened - An entry which could not be opened, when any
 * @throws Error if the history is unknown
 */
const assertHistoryOpened = (
  usable: number,
  unopened: UnopenedEntry | undefined,
): void => {
  if (usable === 0 && unopened !== undefined) {
    throw unknownHistoryError(unopened);
  }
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
 * Finds the entry with the newest date among the named files, reading them one
 * at a time and keeping only the newest so far, so their SDLs do not add up in
 * memory. Unreadable files are skipped with a warning.
 *
 * @param dir - The snapshot directory
 * @param names - The entry file names
 * @returns A promise resolving to the newest readable entry, when any
 * @throws Error if no entry is readable and one could not be opened
 */
const findNewestByDate = async (
  dir: string,
  names: string[],
): Promise<SnapshotFile | undefined> => {
  const unbounded: ByteLimits = {
    total: Number.POSITIVE_INFINITY,
    skipped: Number.POSITIVE_INFINITY,
  };
  let newest: SnapshotFile | undefined;
  let unopened: UnopenedEntry | undefined;
  for (const fileName of names) {
    const file = await readEntry(dir, fileName, true, unbounded);
    if (file instanceof Error) {
      unopened = { fileName, cause: file };
    } else if (
      typeof file === "object" &&
      (newest === undefined || compareSnapshotFiles(file, newest) < 0)
    ) {
      newest = file;
    }
  }
  try {
    assertHistoryOpened(newest === undefined ? 0 : 1, unopened);
  } catch (error: unknown) {
    throw nothingWritten(error as Error);
  }
  return newest;
};

/**
 * Finds the baseline of the next update: the newest generated entry by name.
 * Hand-named files are used only when there is no generated one, the newest
 * entry date winning.
 *
 * @param dir - The snapshot directory
 * @returns A promise resolving to the baseline entry, when any
 * @throws Error if the newest generated entry cannot be read, so an update
 *   never diffs against an older baseline or none at all
 */
const findBaseline = async (dir: string): Promise<SnapshotFile | undefined> => {
  const names = await listEntryNames(dir);
  const fileName = names.find((name) => {
    return GENERATED_ENTRY_NAME.test(name);
  });
  if (fileName === undefined) {
    // No generated name: the newest entry date decides.
    return findNewestByDate(dir, names);
  }
  try {
    const { content } = await readBoundedFile(
      join(dir, fileName),
      Number.POSITIVE_INFINITY,
    );
    return parseSnapshotFile(content, fileName, true);
  } catch (error: unknown) {
    throw unusableBaselineError(fileName, "read", error);
  }
};

/**
 * Loads the schema of the baseline entry, or an empty schema when there is no
 * entry yet.
 *
 * @param newest - The newest entry, when any
 * @returns A promise resolving to the baseline schema
 * @throws Error if the SDL of the entry cannot be loaded
 */
const loadBaseline = async (
  newest: SnapshotFile | undefined,
): Promise<GraphQLSchema> => {
  if (newest === undefined) {
    return emptySchema();
  }
  try {
    // `includeSdl: true` guarantees the SDL is retained.
    return await loadSchemaFromSdl(newest.sdl!);
  } catch (error: unknown) {
    // The file name is a basename, so no absolute path is disclosed.
    throw unusableBaselineError(newest.fileName, "loaded", error);
  }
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
 * @param initial - Whether this is the first entry
 * @param checkDir - See {@link updateSnapshot}
 * @returns A promise resolving to the written entry
 * @throws Error if the file would exceed {@link MAX_SNAPSHOT_FILE_BYTES}, or
 *   see {@link assertReadableEntry}
 */
const writeEntry = async (
  dir: string,
  sdl: string,
  changes: SnapshotEntryFile["changes"],
  initial: boolean,
  checkDir?: CheckSnapshotDir,
): Promise<ChangelogEntry> => {
  const date = new Date().toISOString();
  const hash = createHash("sha256")
    .update(sdl)
    .digest("hex")
    .slice(0, SNAPSHOT_HASH_LENGTH);
  const fileName = `${sanitizeFileDate(date)}-${hash}.json`;
  const entryFile: SnapshotEntryFile = {
    date,
    changes,
    ...(initial ? { initial } : {}),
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
 * current schema. The newest entry is the baseline of the next update.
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
 * @throws Error if the newest generated entry cannot be read, if the SDL of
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
  const compare = resolveCompare(diffModule);
  const newest = await findBaseline(dir);

  const initial = newest === undefined;
  const oldSchema = await loadBaseline(newest);

  const changes = await compare(oldSchema, schema, options);
  assertChangeList(changes);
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
  return writeEntry(
    dir,
    printSchemaReference(schema),
    changes,
    initial,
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
