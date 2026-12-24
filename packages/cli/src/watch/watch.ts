/**
 * Watch mode of the GraphQL Markdown CLI.
 *
 * @module watch
 */
import type {
  CliOptions,
  GraphQLMarkdownCliOptions,
} from "@graphql-markdown/types";
import { startWatchSession } from "@graphql-markdown/core";
import type {
  BuildConfigContext,
  WatchRunInfo,
  WatchSession,
} from "@graphql-markdown/core";
import Logger, { log, LogLevel } from "@graphql-markdown/logger";

import {
  FAILURE_EXIT_CODE,
  RESTART_EXIT_CODE,
  superviseWatch,
  WATCH_CHILD_ENV,
  WATCH_RESTART_ENV,
} from "./supervisor";
import { assertWatchFlags } from "./flags";

/**
 * Internal context set by GraphQL-Markdown entry points.
 */
export type RunContext = BuildConfigContext & {
  /** @internal Extra restart-class paths for watch mode (e.g. a framework config file). */
  watchPaths?: string[];
};

/** Handle on a running watch session. */
export type WatchHandle = WatchSession;

/** Hooks of {@link watchGraphQLMarkdown}. */
export interface WatchHooks {
  /** Stops the session when aborted. */
  signal?: AbortSignal;
  /** Called after every run, including the initial one and failed runs. */
  onAfterRun?: (info: WatchRunInfo) => void;
  /**
   * Called when an input that cannot reload in-process changed (JS config,
   * formatter or loader module...). Without it, a "restart to apply" message is logged.
   */
  onRestartRequired?: (paths: string[]) => void;
  /** @internal Local paths the session depends on, for the CLI supervisor. */
  onWatchPaths?: (paths: string[]) => void;
}

/**
 * Generates the documentation, then regenerates it when the schema changes.
 *
 * Development only. Local schema files are watched, remote ones are polled
 * (`--watch-interval`). Each run reaches the output only when it succeeded and
 * removes the pages of types that no longer exist. This function never
 * restarts the process: see `onRestartRequired`.
 *
 * @param options - Options for configuring the GraphQL Markdown CLI.
 * @param cliOptions - Command-line options (`watchInterval`, `watchClean`...).
 * @param loggerModule - Optional logger module to use.
 * @param context - Optional internal context (telemetry trigger, entry-point defaults).
 * @param hooks - Abort signal and callbacks.
 *
 * @returns A handle whose `close()` stops watching and waits for the run in flight.
 *
 * @throws When the flags are inconsistent or the first run fails.
 *
 * @example
 * ```typescript
 * const watcher = await watchGraphQLMarkdown(
 *   { id: "default" },
 *   { watchInterval: 30 },
 * );
 * await watcher.close();
 * ```
 */
export const watchGraphQLMarkdown = async (
  options: GraphQLMarkdownCliOptions,
  cliOptions?: CliOptions,
  loggerModule?: string,
  context?: RunContext,
  hooks: WatchHooks = {},
): Promise<WatchHandle> => {
  const watchOptions: CliOptions = { ...cliOptions, watch: true };
  assertWatchFlags(watchOptions);
  await Logger(loggerModule);
  return startWatchSession({
    configFileOpts: options,
    cliOptions: watchOptions,
    id: options.id,
    context,
    watchPaths: context?.watchPaths,
    loggerModule,
    intervalSec: watchOptions.watchInterval,
    clean: watchOptions.watchClean,
    ...hooks,
  });
};

const runWatchChild = async (
  options: GraphQLMarkdownCliOptions,
  cliOptions: CliOptions,
  loggerModule?: string,
  context?: RunContext,
): Promise<void> => {
  const controller = new AbortController();
  let started: Promise<WatchHandle> | undefined;
  let stopping = false;

  // Closing waits for the run in flight, then the process exits.
  const stop = (code: number): void => {
    if (stopping) return;
    stopping = true;
    controller.abort();
    void (async (): Promise<void> => {
      try {
        await (await started)?.close();
      } catch {
        // a failed start is reported by the caller
      }
      process.removeAllListeners("SIGINT");
      process.removeAllListeners("SIGTERM");
      process.exit(code);
    })();
  };

  started = watchGraphQLMarkdown(options, cliOptions, loggerModule, context, {
    signal: controller.signal,
    onWatchPaths: (paths) => {
      process.send?.({ type: "watch-paths", paths });
    },
    onAfterRun: () => {
      process.send?.({ type: "watch-run-done" });
    },
    onRestartRequired: (paths) => {
      log(
        `${paths.join(", ")} changed: restarting to apply the change.`,
        LogLevel.info,
      );
      stop(RESTART_EXIT_CODE);
    },
  });

  // persistent: Ctrl+C reaches the child from both the TTY and the supervisor; later signals are ignored while the run finishes
  process.on("SIGINT", () => {
    stop(0);
  });
  process.on("SIGTERM", () => {
    stop(0);
  });
  // The supervisor is gone: nobody can restart this process.
  process.once("disconnect", () => {
    stop(0);
  });

  try {
    await started;
  } catch (error) {
    log(error instanceof Error ? error.message : String(error), "error");
    // Exit, or the IPC channel and the listeners keep the process alive and the supervisor never waits for a change.
    stop(FAILURE_EXIT_CODE);
  }
};

/**
 * Runs `--watch` for the CLI: starts the supervisor in the parent process,
 * and the watch loop in the child it spawns.
 *
 * @param options - Options for configuring the GraphQL Markdown CLI.
 * @param cliOptions - Command-line options.
 * @param loggerModule - Optional logger module to use.
 * @param context - Optional internal context.
 */
export const runWatchCommand = async (
  options: GraphQLMarkdownCliOptions,
  cliOptions: CliOptions,
  loggerModule?: string,
  context?: RunContext,
): Promise<void> => {
  assertWatchFlags(cliOptions);
  if (process.env[WATCH_CHILD_ENV] === "1") {
    // A restarted child is a new process of the same session: its first run reports nothing.
    const childOptions: CliOptions =
      process.env[WATCH_RESTART_ENV] === "1"
        ? { ...cliOptions, telemetry: false }
        : cliOptions;
    await runWatchChild(options, childOptions, loggerModule, context);
    return;
  }
  process.exitCode = await superviseWatch();
};
