/**
 * Directory walking shared by the file watcher and the input state.
 *
 * @module watch/walk
 */
import { readdirSync, statSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";

import type { WatchedGlob } from "./inputs.ts";

/** @internal */
export const isExcluded = (dir: string, exclude: string[]): boolean => {
  return exclude.some((entry) => {
    return isAbsolute(entry) ? resolve(dir) === entry : basename(dir) === entry;
  });
};

const listDirs = (dir: string, exclude: string[]): string[] => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => {
        return entry.isDirectory();
      })
      .map((entry) => {
        return join(dir, entry.name);
      })
      .filter((path) => {
        return !isExcluded(path, exclude);
      });
  } catch {
    return [];
  }
};

/** @internal */
export const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** @internal */
export const walk = (dir: string, exclude: string[]): string[] => {
  if (isExcluded(dir, exclude)) return [];
  return [
    dir,
    ...listDirs(dir, exclude).flatMap((d) => {
      return walk(d, exclude);
    }),
  ];
};

/** @internal */
export const matchesGlob = (name: string, glob: WatchedGlob): boolean => {
  return glob.extension === undefined || name.endsWith(glob.extension);
};
