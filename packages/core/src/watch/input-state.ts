/**
 * State of the local inputs, to find the saves no file watcher reported.
 *
 * @module watch/input-state
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import type { WatchedGlob, WatchInputs } from "./inputs.ts";
import { matchesGlob, walk } from "./walk.ts";

/** State of each input file; `undefined` when it cannot be read. */
export type InputState = Map<string, string | undefined>;

/**
 * State of a restart-class input. A restart is costly: only a change of content
 * counts.
 *
 * @param path - File to read.
 * @returns A hash of its content; `undefined` when it cannot be read.
 */
export const contentState = (path: string): string | undefined => {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return undefined;
  }
};

// A rerun that finds the same schema generates nothing: the file times are enough.
const statState = (path: string): string | undefined => {
  try {
    // `ctimeMs` covers a save that keeps the modification time.
    const { mtimeMs, ctimeMs, size, ino } = statSync(path);
    return `${mtimeMs}:${ctimeMs}:${size}:${ino}`;
  } catch {
    return undefined;
  }
};

const globFiles = (glob: WatchedGlob, exclude: string[]): string[] => {
  const dirs = glob.recursive ? walk(glob.base, exclude) : [glob.base];
  return dirs.flatMap((dir) => {
    try {
      return readdirSync(dir, { withFileTypes: true })
        .filter((entry) => {
          return !entry.isDirectory() && matchesGlob(entry.name, glob);
        })
        .map((entry) => {
          return join(dir, entry.name);
        });
    } catch {
      return [];
    }
  });
};

/**
 * Records the current state of the local inputs.
 *
 * @param inputs - Watched files, globs, restart-class paths and exclusions.
 * @returns The state of each file.
 */
export const readInputState = ({
  files,
  globs,
  restart,
  exclude,
}: Pick<
  WatchInputs,
  "exclude" | "files" | "globs" | "restart"
>): InputState => {
  const watched = [
    ...files.map(({ path }) => {
      return path;
    }),
    ...globs.flatMap((glob) => {
      return globFiles(glob, exclude);
    }),
  ];
  return new Map([
    ...watched.map((path) => {
      return [path, statState(path)] as const;
    }),
    ...restart.map((path) => {
      return [path, contentState(path)] as const;
    }),
  ]);
};

/**
 * Lists the files that were added, removed or saved between two states.
 *
 * @param before - The earlier state.
 * @param after - The later state.
 * @returns The paths whose state differs.
 */
export const changedInputs = (
  before: InputState,
  after: InputState,
): string[] => {
  return [...new Set([...before.keys(), ...after.keys()])].filter((path) => {
    return before.get(path) !== after.get(path);
  });
};
