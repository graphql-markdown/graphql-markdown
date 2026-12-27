/**
 * The baseline of a snapshot update: the entries which nothing follows, and
 * what they already record.
 *
 * @module
 */

import { join } from "node:path";
import { log, LogLevel } from "@graphql-markdown/logger";
import type { GraphQLSchema } from "@graphql-markdown/types";
import { emptySchema, loadSchemaFromSdl } from "../schema/loader.ts";
import { nothingWritten, type UnopenedEntry } from "./errors.ts";
import {
  findCycle,
  findFork,
  findHeads,
  remainingChanges,
  type RecordedSinceFork,
  type SnapshotHistory,
} from "./history.ts";
import type { SnapshotEntryFile } from "../types.ts";
import {
  type SnapshotFile,
  readBoundedFile,
  parseSnapshotFile,
  compareSnapshotFiles,
  listEntryNames,
  unusableBaselineError,
  type ByteLimits,
  readEntry,
  assertHistoryOpened,
  SNAPSHOT_HASH_LENGTH,
} from "./entry-files.ts";

/** Last instant which a four-digit year, so an entry date, can express. */
const MAX_ENTRY_TIME: number = Date.parse("9999-12-31T23:59:59.999Z");

/**
 * Name of an entry file written by {@link updateSnapshot}
 * (`<iso date>-<hash>.json`). Other files of the directory are foreign.
 */
const GENERATED_ENTRY_NAME: RegExp = new RegExp(
  String.raw`^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z-[\da-f]{${SNAPSHOT_HASH_LENGTH}}\.json$`,
);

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

/** The snapshot directory as needed by an update. */
interface UpdateHistory {
  /** The parents of each entry, among the listed ones. */
  history: SnapshotHistory;
  /** The entries nothing follows, which are the baseline of the update. */
  heads: string[];
}

/**
 * Reads an entry which the update cannot do without.
 *
 * @param dir - The snapshot directory
 * @param fileName - The entry file name
 * @returns A promise resolving to the entry, with its SDL
 * @throws Error if the entry cannot be read
 */
export const openEntry = async (
  dir: string,
  fileName: string,
): Promise<SnapshotFile> => {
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
 * Reads which entries each entry follows, one file at a time so their content
 * does not add up in memory. A generated entry without `parents` follows the
 * previous one by name, as does an unreadable one. Missing parents are ignored.
 *
 * @param dir - The snapshot directory
 * @param names - All the entry names, newest name first
 * @param generated - The generated ones
 * @returns A promise resolving to the history and the unreadable generated
 *   entries
 */
const readHistory = async (
  dir: string,
  names: string[],
  generated: string[],
): Promise<{ history: SnapshotHistory; unreadable: string[] }> => {
  const listed = new Set(names);
  const history = new Map<string, string[]>();
  const unreadable: string[] = [];
  for (const fileName of names) {
    const index = generated.indexOf(fileName);
    const previous = index === -1 ? [] : generated.slice(index + 1, index + 2);
    let parents: string[] | undefined;
    try {
      const { content } = await readBoundedFile(
        join(dir, fileName),
        Number.POSITIVE_INFINITY,
      );
      parents = parseSnapshotFile(content, fileName, false).parents;
    } catch {
      // It only matters more if the update has to read it again.
      if (index !== -1) {
        unreadable.push(fileName);
      }
    }
    history.set(
      fileName,
      (parents ?? previous).filter((parent) => {
        return listed.has(parent);
      }),
    );
  }
  return { history, unreadable };
};

/**
 * Finds the baseline of the next update: the generated entries which no other
 * one follows. Hand-named files are used only when there is no generated one,
 * the newest entry date winning.
 *
 * @param dir - The snapshot directory
 * @returns A promise resolving to the history and its heads
 * @throws Error if the generated entries follow each other in a circle, or see
 *   {@link findNewestByDate}
 */
export const findBaseline = async (dir: string): Promise<UpdateHistory> => {
  const names = await listEntryNames(dir);
  const generated = names.filter((name) => {
    return GENERATED_ENTRY_NAME.test(name);
  });
  if (generated.length === 0) {
    // No generated name: the newest entry date decides.
    const newest = await findNewestByDate(dir, names);
    const heads = newest === undefined ? [] : [newest.fileName];
    return { history: new Map(), heads };
  }
  const { history, unreadable } = await readHistory(dir, names, generated);
  const heads = findHeads(history, generated);
  if (heads.length === 0) {
    const circle = findCycle(history, generated[0])
      .map((name) => {
        return `"${name}"`;
      })
      .join(", ");
    throw new Error(
      `The snapshot entries ${circle} follow each other in a circle, so there is no newest entry. Nothing was written. Restore them from version control, then run the command again.`,
    );
  }
  // An unreadable head stops the update with its own error.
  for (const fileName of unreadable) {
    if (!heads.includes(fileName)) {
      log(
        `The snapshot entry "${fileName}" could not be read, so it is taken to follow the entry before it. Restore it from version control.`,
        LogLevel.warn,
      );
    }
  }
  return { history, heads };
};

/**
 * Loads the schema of an entry.
 *
 * @param entry - The entry, read with its SDL
 * @returns A promise resolving to the schema
 * @throws Error if the SDL of the entry cannot be loaded
 */
const loadBaseline = async (entry: SnapshotFile): Promise<GraphQLSchema> => {
  try {
    // `openEntry` retains the SDL.
    return await loadSchemaFromSdl(entry.sdl!);
  } catch (error: unknown) {
    // The file name is a basename, so no absolute path is disclosed.
    throw unusableBaselineError(entry.fileName, "loaded", error);
  }
};

/** Comparison of two schemas, resolving to a checked list of changes. */
export type Compare = (
  oldSchema: GraphQLSchema,
  newSchema: GraphQLSchema,
) => Promise<SnapshotEntryFile["changes"]>;

/**
 * Gets what another head recorded since it forked from a head.
 *
 * @param dir - The snapshot directory
 * @param baseline - The history
 * @param head - The head
 * @param other - The other head, with its schema
 * @param compare - The comparison
 * @returns A promise resolving to the recorded changes
 */
const readRecorded = async (
  dir: string,
  { history }: UpdateHistory,
  head: string,
  other: { name: string; schema: GraphQLSchema },
  compare: Compare,
): Promise<RecordedSinceFork> => {
  const { fork, side } = findFork(history, head, other.name);
  const forkSchema =
    fork === undefined
      ? emptySchema()
      : await loadBaseline(await openEntry(dir, fork));
  const sideChanges: SnapshotEntryFile["changes"] = [];
  for (const name of side) {
    sideChanges.push(...(await openEntry(dir, name)).changes);
  }
  return {
    net: await compare(forkSchema, other.schema),
    side: sideChanges,
  };
};

/**
 * Gets the changes of the current schema which are in no entry yet.
 *
 * @param dir - The snapshot directory
 * @param baseline - The history
 * @param entries - The heads, read
 * @param schema - The current schema
 * @param compare - The comparison
 * @returns A promise resolving to the changes
 */
export const diffHeads = async (
  dir: string,
  baseline: UpdateHistory,
  entries: SnapshotFile[],
  schema: GraphQLSchema,
  compare: Compare,
): Promise<SnapshotEntryFile["changes"]> => {
  const heads: { name: string; schema: GraphQLSchema }[] = [];
  for (const entry of entries) {
    heads.push({
      name: entry.fileName,
      schema: await loadBaseline(entry),
    });
  }
  if (heads.length < 2) {
    return compare(heads[0]?.schema ?? emptySchema(), schema);
  }
  const results: Parameters<typeof remainingChanges>[0] = [];
  for (const head of heads) {
    const recorded: RecordedSinceFork[] = [];
    for (const other of heads) {
      if (other !== head) {
        recorded.push(
          await readRecorded(dir, baseline, head.name, other, compare),
        );
      }
    }
    results.push({ changes: await compare(head.schema, schema), recorded });
  }
  return remainingChanges(results);
};

/**
 * Gets the date of a new entry: now, and always after the entries it follows.
 *
 * @param entries - The entries followed
 * @returns The date
 */
export const nextEntryDate = (entries: SnapshotFile[]): string => {
  const now = Date.now();
  const latest = Math.max(
    ...entries.map((entry) => {
      return Date.parse(entry.date);
    }),
  );
  if (latest > now) {
    log(
      "A snapshot entry is dated in the future: the new entry is dated after it. Check the clock of the machine which wrote it.",
      LogLevel.warn,
    );
  }
  return new Date(
    Math.max(now, Math.min(latest + 1, MAX_ENTRY_TIME)),
  ).toISOString();
};
