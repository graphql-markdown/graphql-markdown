/**
 * Output adapter that stages writes in memory before they reach the real target.
 *
 * @packageDocumentation
 */

import type { OutputAdapter } from "@graphql-markdown/types";

/**
 * Options for {@link createStagingAdapter}.
 */
export interface StagingAdapterOptions {
  /** Paths written by an earlier run. Reads of these paths see nothing until rewritten in this run. */
  previousPaths?: ReadonlySet<string>;
}

/**
 * Outcome of {@link StagingResult.flush}.
 */
export interface FlushResult {
  /** Paths written to the target because their content changed or was new. */
  written: string[];
  /** Paths whose content already matched the target. */
  unchanged: string[];
  /** Paths from the previous run, not written in this one, removed from the target. */
  removed: string[];
  /** Paths that should have been removed, but the target has no `removeFile`. */
  stale: string[];
}

/**
 * Result of {@link createStagingAdapter}.
 */
export interface StagingResult {
  /** Adapter to hand to the generator. Writes are kept in memory. */
  adapter: OutputAdapter;
  /**
   * Applies the staged pages to the target. The adapter never calls it by
   * itself: the caller decides, and should do so only after a successful run.
   */
  flush: () => Promise<FlushResult>;
  /** Paths written through the adapter in this run. */
  writtenPaths: () => ReadonlySet<string>;
}

/**
 * Wraps a target adapter so a run writes into memory first.
 *
 * Reads see this run's staged content; paths from `previousPaths` that were not
 * rewritten yet read as missing (so merging formatters rebuild instead of
 * merging stale entries); anything else is read from the target.
 * Each call returns a new adapter identity.
 *
 * Nothing reaches the target until `flush()`, which the caller runs only after
 * a successful run. `ensureDir` creates directories right away, but a
 * `forceEmpty` request is held and applied on flush, before the writes.
 *
 * @param target - adapter receiving the content on flush.
 * @param options - see {@link StagingAdapterOptions}.
 */
export const createStagingAdapter = (
  target: OutputAdapter,
  options: StagingAdapterOptions = {},
): StagingResult => {
  const previousPaths = options.previousPaths ?? new Set<string>();
  const staged = new Map<string, string>();

  const adapter: OutputAdapter = {
    writeFile: async (filePath, content): Promise<void> => {
      staged.set(filePath, content);
    },
    readFile: async (filePath) => {
      const content = staged.get(filePath);
      if (content !== undefined) {
        return content;
      }
      if (previousPaths.has(filePath)) {
        return undefined;
      }
      return target.readFile(filePath);
    },
  };

  // Directories to empty on flush. `forceEmpty` is never forwarded while
  // staging: it would wipe the live output before the run is known to succeed.
  const pendingEmpty = new Set<string>();

  if (target.ensureDir) {
    const ensureDir = target.ensureDir.bind(target);
    adapter.ensureDir = async (dirPath, dirOptions): Promise<void> => {
      if (dirOptions?.forceEmpty === true) {
        pendingEmpty.add(dirPath);
      }
      await ensureDir(dirPath);
    };
  }

  const flush = async (): Promise<FlushResult> => {
    const result: FlushResult = {
      written: [],
      unchanged: [],
      removed: [],
      stale: [],
    };

    // Three phases, each in parallel: empty folders, then write, then remove.
    const toEmpty = [...pendingEmpty];
    pendingEmpty.clear();
    await Promise.all(
      toEmpty.map(async (dirPath) => {
        return target.ensureDir?.(dirPath, { forceEmpty: true });
      }),
    );

    const entries = [...staged];
    const changed = await Promise.all(
      entries.map(async ([filePath, content]) => {
        if ((await target.readFile(filePath)) === content) {
          return false;
        }
        await target.writeFile(filePath, content);
        return true;
      }),
    );
    entries.forEach(([filePath], index) => {
      (changed[index] ? result.written : result.unchanged).push(filePath);
    });

    const leftover = [...previousPaths].filter((filePath) => {
      return !staged.has(filePath);
    });
    if (target.removeFile) {
      const { removeFile } = target;
      await Promise.all(
        leftover.map(async (filePath) => {
          return removeFile.call(target, filePath);
        }),
      );
      result.removed.push(...leftover);
    } else {
      result.stale.push(...leftover);
    }

    return result;
  };

  return {
    adapter,
    flush,
    writtenPaths: (): ReadonlySet<string> => {
      return new Set(staged.keys());
    },
  };
};
