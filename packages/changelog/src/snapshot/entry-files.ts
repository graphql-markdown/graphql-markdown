/**
 * Reading of the snapshot entry files. A committed directory is untrusted
 * input.
 *
 * @module
 */

import { constants } from "node:fs";
import { lstat, open, readdir, stat, type FileHandle } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isSchemaChange, pickSchemaChange } from "@graphql-markdown/diff";
import { log, LogLevel } from "@graphql-markdown/logger";
import { compareCodeUnits } from "@graphql-markdown/utils";
import {
  describeFailure,
  snapshotDirError,
  unknownHistoryError,
  type UnopenedEntry,
} from "./errors.ts";
import { compareEntryDates, isValidEntryDate } from "../entry/dates.ts";
import type { SnapshotEntryFile } from "../types.ts";

/**
 * Maximum total size (256 MiB) of the entries kept when rendering, newest
 * first: it bounds the memory of a docs
 * build, which can read up to {@link MAX_SNAPSHOT_ENTRIES} files.
 */
export const MAX_SNAPSHOT_TOTAL_BYTES: number = 268_435_456;

/** Length of the SDL hash prefix used in snapshot file names. */
export const SNAPSHOT_HASH_LENGTH: number = 12;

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

/** Longest entry file name accepted in `parents`, the usual system limit. */
const MAX_PARENT_NAME_LENGTH: number = 255;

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

/**
 * A parsed snapshot entry file, with its file name. The SDL is optional: it
 * is only retained when the caller needs it (the baseline diff of
 * {@link updateSnapshot}); metadata-only reads drop it so the potentially
 * large SDL strings stay out of memory.
 */
export interface SnapshotFile extends Omit<SnapshotEntryFile, "sdl"> {
  /** The file name (without directory), also used as the entry ref. */
  fileName: string;
  /** The stored SDL, only present when `includeSdl` was set. */
  sdl?: string;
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
export const isSnapshotEntryFile = (
  value: unknown,
): value is SnapshotEntryFile => {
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
export const readBoundedFile = async (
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
 * Gets the usable names of the `parents` of an entry. A bad value does not make
 * the entry invalid: the names are only looked up among the listed files.
 *
 * @param parents - The parsed value
 * @returns The names, `undefined` when the entry does not list any
 */
const pickParents = (parents: unknown): string[] | undefined => {
  return Array.isArray(parents)
    ? parents.filter((name): name is string => {
        return (
          typeof name === "string" && name.length <= MAX_PARENT_NAME_LENGTH
        );
      })
    : undefined;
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
export const parseSnapshotFile = (
  content: string,
  fileName: string,
  includeSdl: boolean,
): SnapshotFile => {
  const parsed = parseJson(content);
  if (!isSnapshotEntryFile(parsed)) {
    throw new Error("unexpected entry shape");
  }
  const parents = pickParents(parsed.parents);
  const file: SnapshotFile = {
    date: parsed.date,
    changes: parsed.changes.map(pickSchemaChange),
    ...(parsed.initial === true ? { initial: true } : {}),
    ...(parents === undefined ? {} : { parents }),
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
export const compareSnapshotFiles = (
  a: SnapshotFile,
  b: SnapshotFile,
): number => {
  const byDate = compareEntryDates(a.date, b.date);
  return byDate !== 0 ? byDate : compareCodeUnits(a.fileName, b.fileName);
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
export const listEntryNames = async (dir: string): Promise<string[]> => {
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
export const errorMessage = (error: unknown): string => {
  return error instanceof Error ? error.message : String(error);
};

/**
 * Gets the way to recover from an entry which cannot serve as baseline.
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
 * Builds the error of an update which cannot use an entry.
 *
 * @param fileName - The entry file name
 * @param step - What failed on the entry
 * @param error - The failure
 * @returns The error, with the way to recover
 */
export const unusableBaselineError = (
  fileName: string,
  step: "loaded" | "read",
  error: unknown,
): Error => {
  return new Error(
    `The snapshot entry "${fileName}" could not be ${step} (${describeFailure(error) ?? errorMessage(error)}), so it cannot be used as the baseline of the update. Nothing was written. ${baselineAdvice(error)}`,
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
export interface ByteLimits {
  total: number;
  skipped: number;
}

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
export const readEntry = async (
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
export const assertHistoryOpened = (
  usable: number,
  unopened: UnopenedEntry | undefined,
): void => {
  if (usable === 0 && unopened !== undefined) {
    throw unknownHistoryError(unopened);
  }
};
