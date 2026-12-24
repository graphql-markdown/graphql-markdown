/**
 * Thin parent process for `--watch`.
 *
 * The parent re-runs the same command as a child, which runs the watch loop.
 * Inputs that cannot be reloaded in-process (JS config, formatter modules...)
 * make the child exit with {@link RESTART_EXIT_CODE}; the parent then starts a
 * new child. When the child crashes, the parent watches the paths the child
 * reported and starts it again on the next change, so a broken config never
 * causes a crash loop.
 *
 * @module supervisor
 */
import { spawn as nodeSpawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { log, LogLevel } from "@graphql-markdown/logger";
import { createFileWatcher, createScheduler } from "@graphql-markdown/core";

/** Set to `1` in the environment of the child process that runs the watch loop. */
export const WATCH_CHILD_ENV = "GRAPHQL_MARKDOWN_WATCH_CHILD";

/**
 * Set to `1` in the environment of every child started after the first one,
 * whether it follows a restart request or a crash. The child uses it to skip
 * the telemetry of the first run, which the first child already sent.
 */
export const WATCH_RESTART_ENV = "GRAPHQL_MARKDOWN_WATCH_RESTARTED";

/**
 * Exit code of a child asking to be started again. 75 is `EX_TEMPFAIL` from
 * `sysexits.h` ("try again"); no Node.js error uses it.
 */
export const RESTART_EXIT_CODE = 75;

/**
 * Exit code of a child whose first run failed. The supervisor waits for a
 * change of the reported paths, then starts a new child.
 */
export const FAILURE_EXIT_CODE = 1;

/**
 * Delay, after a crash, before looking for a save the new file watcher cannot
 * report: one made before the child exited, or while the watcher was starting.
 */
const MISSED_SAVE_CHECK_MS = 500;

/**
 * Restarts for a missed save allowed in a row, that is with no event from the
 * file watcher and no successful run between them. It stops a configuration
 * writing new content at each load from restarting the command through this
 * check without end.
 *
 * @internal
 */
export const MAX_MISSED_SAVE_RESTARTS = 3;

/** Message the child sends with the local paths a restart depends on. */
interface WatchPathsMessage {
  type: "watch-paths";
  paths: string[];
}

/** Message the child sends after each of its runs. */
interface RunDoneMessage {
  type: "watch-run-done";
}

/** Options of {@link superviseWatch}; the defaults re-run the current process. */
export interface SupervisorOptions {
  execPath?: string;
  execArgv?: string[];
  /** Full `process.argv`: the first entry (the executable) is dropped. */
  argv?: string[];
  env?: NodeJS.ProcessEnv;
  spawn?: typeof nodeSpawn;
}

const isWatchPaths = (message: unknown): message is WatchPathsMessage => {
  const candidate = message as Partial<WatchPathsMessage> | null;
  return candidate?.type === "watch-paths" && Array.isArray(candidate.paths);
};

const isRunDone = (message: unknown): message is RunDoneMessage => {
  return (message as Partial<RunDoneMessage> | null)?.type === "watch-run-done";
};

// Contents, not file times: a file can be dated in the future, or be rewritten
// as it was by the configuration that reads it.
const contentHash = (path: string): string | undefined => {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return undefined;
  }
};

/**
 * Runs the current command as a supervised child and keeps it alive across
 * restart requests and crashes, until a signal asks it to stop.
 *
 * @param options - Process to re-run; defaults to the current one.
 * @returns The exit code of the parent: 0 after a stop, else the child's.
 */
export const superviseWatch = async (
  options: SupervisorOptions = {},
): Promise<number> => {
  const {
    execPath = process.execPath,
    execArgv = process.execArgv,
    argv = process.argv,
    env = process.env,
    spawn = nodeSpawn,
  } = options;

  return new Promise<number>((resolve) => {
    let child: ChildProcess | undefined;
    let paths: string[] = [];
    let stopping = false;
    let waiting = false;
    let waiter: { close: () => void } | undefined;
    let hasSpawned = false;
    // Content of each path before the child read it.
    let unread = new Map<string, string | undefined>();
    // Restarts for a missed save in a row, see MAX_MISSED_SAVE_RESTARTS.
    let missedSaveRestarts = 0;
    let runDone = false;
    let missedSaveCheck: NodeJS.Timeout | undefined;
    // Assigned below: they refer to each other.
    let start: () => void = () => {
      return undefined;
    };
    let onSignal: (signal: NodeJS.Signals) => void = () => {
      return undefined;
    };

    const scheduler = createScheduler({
      run: () => {
        if (waiting && !stopping) start();
      },
    });

    const stopWaiting = (): void => {
      clearTimeout(missedSaveCheck);
      waiter?.close();
      waiter = undefined;
      waiting = false;
    };

    const finish = (code: number): void => {
      stopWaiting();
      void scheduler.close();
      process.off("SIGINT", onSignal);
      process.off("SIGTERM", onSignal);
      resolve(code);
    };

    const waitForChange = (code: number): void => {
      if (paths.length === 0) {
        finish(code);
        return;
      }
      log(
        `The watch process stopped (exit code ${code}). Waiting for a change in ${paths.join(", ")} to start it again.`,
        LogLevel.warn,
      );
      waiting = true;
      waiter = createFileWatcher({
        files: paths.map((path) => {
          return { path };
        }),
        globs: [],
        exclude: [],
        onChange: () => {
          missedSaveRestarts = 0;
          scheduler.trigger("change");
        },
      });
      missedSaveCheck = setTimeout(() => {
        const missed = paths.some((path) => {
          return contentHash(path) !== unread.get(path);
        });
        if (missed && missedSaveRestarts < MAX_MISSED_SAVE_RESTARTS) {
          missedSaveRestarts += 1;
          scheduler.trigger("change");
        }
      }, MISSED_SAVE_CHECK_MS);
    };

    const onExit = (code: number | null): void => {
      child = undefined;
      if (stopping || code === 0) {
        finish(0);
      } else if (code === RESTART_EXIT_CODE) {
        start();
      } else {
        waitForChange(code ?? 1);
      }
    };

    start = (): void => {
      stopWaiting();
      unread = new Map(
        paths.map((path) => {
          return [path, contentHash(path)];
        }),
      );
      runDone = false;
      const restarted = hasSpawned;
      hasSpawned = true;
      const spawned = spawn(execPath, [...execArgv, ...argv.slice(1)], {
        stdio: ["inherit", "inherit", "inherit", "ipc"],
        env: {
          ...env,
          [WATCH_CHILD_ENV]: "1",
          ...(restarted ? { [WATCH_RESTART_ENV]: "1" } : {}),
        },
      });
      child = spawned;
      spawned.on("message", (message: unknown) => {
        // Sent only once the first run succeeded.
        if (isRunDone(message)) {
          runDone = true;
          missedSaveRestarts = 0;
        }
        if (!isWatchPaths(message)) return;
        paths = message.paths;
        // Paths are reported before they are loaded. A rerun reads any earlier
        // save, so it replaces what was recorded.
        for (const path of paths) {
          if (runDone || !unread.has(path)) unread.set(path, contentHash(path));
        }
      });
      spawned.on("error", (error) => {
        log(`Cannot start the watch process: ${error.message}`, "error");
        child = undefined;
        finish(1);
      });
      spawned.on("exit", onExit);
    };

    onSignal = (signal): void => {
      stopping = true;
      if (child) {
        child.kill(signal);
      } else {
        finish(0);
      }
    };

    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);
    start();
  });
};
