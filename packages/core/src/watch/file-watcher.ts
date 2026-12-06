/**
 * Non-recursive file system watcher built on `node:fs`.
 *
 * Parent directories are watched (atomic-rename saves replace the file) and
 * events are filtered by file name. Glob base directories are walked once and
 * every directory gets its own watcher, which keeps inotify usage bounded.
 *
 * @module watch/file-watcher
 */
import { type FSWatcher, readdirSync, statSync, watch } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

import type { WatchedFile, WatchedGlob } from "./inputs.ts";

export interface FileWatcherOptions {
  files: WatchedFile[];
  globs: WatchedGlob[];
  /** Directory names or absolute paths to skip while walking. */
  exclude: string[];
  /** Called with the raw changed paths; debouncing is up to the caller. */
  onChange: (paths: string[]) => void;
}

export interface FileWatcher {
  close: () => void;
}

const isExcluded = (dir: string, exclude: string[]): boolean => {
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

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

const walk = (dir: string, exclude: string[]): string[] => {
  if (isExcluded(dir, exclude)) return [];
  return [
    dir,
    ...listDirs(dir, exclude).flatMap((d) => {
      return walk(d, exclude);
    }),
  ];
};

/**
 * Starts watching files and glob trees.
 *
 * @param options - Files, globs, exclusions and the change callback.
 * @returns A handle to stop every watcher.
 */
export const createFileWatcher = ({
  files,
  globs,
  exclude,
  onChange,
}: FileWatcherOptions): FileWatcher => {
  const watchers = new Map<string, FSWatcher>();
  const fileNames = new Map<string, Set<string>>();
  const globDirs = new Map<string, WatchedGlob[]>();
  let closed = false;
  let onEvent: (dir: string, name: string | null) => void = () => {
    return undefined;
  };

  const add = (dir: string): void => {
    if (watchers.has(dir)) return;
    try {
      const watcher = watch(dir, (_event, name) => {
        onEvent(dir, name === null ? null : String(name));
      });
      watcher.on("error", () => {
        watcher.close();
        watchers.delete(dir);
      });
      watchers.set(dir, watcher);
    } catch {
      // directory missing or unreadable: nothing to watch
    }
  };

  const register = (dir: string, owners: WatchedGlob[]): void => {
    globDirs.set(dir, [...new Set([...(globDirs.get(dir) ?? []), ...owners])]);
    add(dir);
  };

  // Only recursive globs reach into subdirectories, including new ones.
  const addTree = (dir: string, owners: WatchedGlob[]): void => {
    register(dir, owners);
    const deep = owners.filter((glob) => {
      return glob.recursive;
    });
    if (deep.length === 0) return;
    for (const path of walk(dir, exclude)) {
      if (path !== dir) register(path, deep);
    }
  };

  // A new directory under a recursive glob must be watched too.
  const watchNewDirectory = (
    path: string,
    matchingGlobs: WatchedGlob[],
  ): void => {
    const deepGlobs = matchingGlobs.filter((glob) => {
      return glob.recursive;
    });
    if (deepGlobs.length === 0) return;
    if (isExcluded(path, exclude) || !isDirectory(path)) return;
    addTree(path, deepGlobs);
  };

  onEvent = (dir: string, name: string | null): void => {
    if (closed || name === null) return;
    const path = join(dir, name);
    const names = fileNames.get(dir);
    const matchesFile = names?.has(name) ?? false;
    const matchingGlobs = globDirs.get(dir) ?? [];
    const matchesGlob = matchingGlobs.some((glob) => {
      return glob.extension === undefined || name.endsWith(glob.extension);
    });
    watchNewDirectory(path, matchingGlobs);
    if (matchesFile || matchesGlob) onChange([path]);
  };

  for (const { path } of files) {
    const dir = dirname(path);
    fileNames.set(dir, (fileNames.get(dir) ?? new Set()).add(basename(path)));
    add(dir);
  }
  for (const glob of globs) {
    addTree(glob.base, [glob]);
  }

  return {
    close: (): void => {
      closed = true;
      for (const watcher of watchers.values()) watcher.close();
      watchers.clear();
    },
  };
};
