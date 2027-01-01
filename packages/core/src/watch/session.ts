/**
 * Watch session: regenerates the documentation when the schema, or the
 * configuration it depends on, changes.
 *
 * @module watch/session
 */
import { resolve } from "node:path";
import type { GraphQLSchema } from "graphql";

import { log, LogLevel } from "@graphql-markdown/logger";
import type {
  CliOptions,
  ConfigOptions,
  Maybe,
  Options,
} from "@graphql-markdown/types";
import { createStagingAdapter, fsOutputAdapter } from "@graphql-markdown/utils";

import { buildConfig } from "../config/index.ts";
import { generateDocFromSchema, loadGraphqlSchema } from "../generator.ts";
import {
  getConfigFilepath,
  loadConfiguration,
} from "../config/graphql-config.ts";
import { hashHomepage } from "../homepage-state.ts";
import type { BuildConfigContext } from "../telemetry.ts";
import { createFileWatcher, type FileWatcher } from "./file-watcher.ts";
import { fingerprintConfig } from "./fingerprint.ts";
import {
  changedInputs,
  contentState,
  type InputState,
  readInputState,
} from "./input-state.ts";
import { resolveWatchInputs, type WatchInputs } from "./inputs.ts";
import { maskPointer, maskUrlsInText } from "./mask.ts";
import {
  createPoller,
  DEFAULT_POLL_INTERVAL_SEC,
  MIN_POLL_INTERVAL_SEC,
} from "./poller.ts";
import { pollerDownMessage } from "./poll-messages.ts";
import { leasePoller, type PollerLease } from "./poller-registry.ts";
import { createScheduler, type Scheduler } from "./scheduler.ts";
import { resolveSchemaHasher, type SchemaHasher } from "./schema-hash.ts";

/**
 * Hash recorded when the session started without the remote schema, so that
 * the first successful poll counts as a change.
 */
const DEGRADED_HASH = "remote-unavailable";
const INITIAL_REASON = "initial";
const POLL_REASON = "poll";
/** Pages listed in a "stale pages" warning before the list is cut. */
const MAX_LISTED_STALE = 10;

/** Outcome of one run, handed to `onAfterRun`. */
export interface WatchRunInfo {
  /** What triggered the run (`initial`, `poll`, or changed file paths). */
  reasons: string[];
  /** The run found nothing to regenerate. */
  skipped: boolean;
  /** Pages generated. */
  pages: number;
  /** Files written to the output. */
  written: number;
  /** Stale files removed from the output. */
  removed: number;
  /** Output folder of the run's resolved config; absent when the config failed to build. */
  outputDir?: string;
  /** Error that made the run fail; the previous output is kept. */
  error?: unknown;
}

/** Parameters of {@link startWatchSession}. */
export interface WatchSessionParams {
  /** Configuration-file options, as given to `buildConfig`. */
  configFileOpts: Maybe<ConfigOptions>;
  cliOptions?: CliOptions | null;
  /** Project id. */
  id?: string | null;
  context?: BuildConfigContext;
  loggerModule?: string;
  /** Seconds between two polls of a remote schema. */
  intervalSec?: number;
  /** Empty the output folder on the first run only. */
  clean?: boolean;
  /** Stops the session when aborted. */
  signal?: AbortSignal;
  onAfterRun?: (info: WatchRunInfo) => void;
  /** Called, once the in-flight run is over, when an input needs a restart to apply. */
  onRestartRequired?: (paths: string[]) => void;
  /**
   * Called with the local paths the session depends on, so a supervisor can
   * restart a crashed session when one changes.
   *
   * @internal
   */
  onWatchPaths?: (paths: string[]) => void;
  /**
   * Extra restart-class paths (for example a framework config file).
   *
   * @internal
   */
  watchPaths?: string[];
}

/** Handle on a running session. */
export interface WatchSession {
  /** Stops watching and waits for the run in flight. */
  close: () => Promise<void>;
}

interface Snapshot {
  hash: string;
  fingerprint: string;
  /**
   * Hash of the custom homepage, which the schema hash does not see; absent
   * when there is none to read.
   */
  homepageHash?: string;
  /**
   * Serialized `diffMethod` and `schemaLocation` of the run that produced this
   * snapshot: the hash is only comparable against hashes produced by the same
   * hasher (L10).
   */
  hasherKey: string;
}

interface SessionState {
  config?: Options;
  last?: Snapshot;
  previousPaths: ReadonlySet<string>;
  preloaded?: GraphQLSchema;
  inputsKey?: string;
  pollKey?: string;
  lease?: PollerLease;
  watcher?: FileWatcher;
  restartWatcher?: FileWatcher;
  restartRequested: Set<string>;
  /** State of the inputs before the first run loaded them. */
  loaded: InputState;
  /** Inputs resolved by the first run. */
  firstInputs?: WatchInputs;
  /** Changes reported during the first run; `undefined` once it is over. */
  held?: (() => void)[];
  hasher?: SchemaHasher;
  hasherKey?: string;
}

type LocationLike = string[] | string;

const errorMessage = (error: unknown): string => {
  return maskUrlsInText(error instanceof Error ? error.message : String(error));
};

/**
 * Serializes a value into a cache key safely. `JSON.stringify` throws on
 * circular structures, which would crash the watch session; fall back to a
 * string representation in that case. A collision only means a cache is
 * re-resolved one extra time, which is harmless.
 *
 * @internal
 */
const safeSerialize = (value: unknown): string => {
  try {
    return JSON.stringify(value);
  } catch {
    try {
      return String(value);
    } catch {
      return Object.prototype.toString.call(value);
    }
  }
};

// `force` and `diffMethod` only matter to the first run; neither changes the pages.
const fingerprintOf = (config: Options): string => {
  return fingerprintConfig({
    ...config,
    force: undefined,
    diffMethod: undefined,
  });
};

const sessionConfig = async (
  params: WatchSessionParams,
  first: boolean,
): Promise<Options> => {
  const cliOpts: CliOptions = { ...params.cliOptions };
  if (first) {
    if (params.clean) cliOpts.force = true;
    const config = await buildConfig(
      params.configFileOpts,
      cliOpts,
      params.id,
      params.context,
    );
    return config;
  }
  // Reruns report nothing: one config event and one generate event per session.
  const config = await buildConfig(
    params.configFileOpts,
    { ...cliOpts, force: false, telemetry: false },
    params.id,
    { ...params.context, trigger: undefined },
  );
  return { ...config, force: false, telemetryContext: undefined };
};

const loadSchema = async (config: Options): Promise<GraphQLSchema> => {
  const schema = await loadGraphqlSchema(
    config.schemaLocation as LocationLike,
    config.loaders,
  );
  if (!schema) throw new Error("Cannot load the GraphQL schema.");
  return schema;
};

const localPointers = (
  location: unknown,
  inputs: WatchInputs,
): LocationLike | undefined => {
  const remote = new Set(
    inputs.polled.map(({ pointer }) => {
      return pointer;
    }),
  );
  if (!Array.isArray(location)) return undefined;
  const local = (location as string[]).filter((pointer) => {
    return !remote.has(pointer);
  });
  return local.length > 0 && local.length < location.length ? local : undefined;
};

// Degraded start: a remote that is down must not prevent a session that has
// local schema files; the poller brings the remote part back later.
const loadInitialSchema = async (
  config: Options,
  inputs: WatchInputs,
): Promise<{ schema: GraphQLSchema; degraded: boolean }> => {
  try {
    return { schema: await loadSchema(config), degraded: false };
  } catch (error) {
    const local = localPointers(config.schemaLocation, inputs);
    if (!local) throw error;
    log(
      `Cannot load every schema pointer (${errorMessage(error)}). Starting with the local ones; polling will pick up the rest.`,
      LogLevel.warn,
    );
    const schema = await loadSchema({ ...config, schemaLocation: local });
    return { schema, degraded: true };
  }
};

interface SchemaRequest {
  config: Options;
  inputs: WatchInputs;
  reasons: string[];
  first: boolean;
  preloaded?: GraphQLSchema;
}

// A schema the poller already loaded is reused only when polling is the sole
// reason for the run: any other trigger reloads the full pointer set.
const resolveSchema = async ({
  config,
  inputs,
  reasons,
  first,
  preloaded,
}: SchemaRequest): Promise<{ schema: GraphQLSchema; degraded: boolean }> => {
  if (first) return loadInitialSchema(config, inputs);
  const fromPoll =
    preloaded !== undefined &&
    reasons.every((reason) => {
      return reason === POLL_REASON;
    });
  return {
    schema: fromPoll ? preloaded : await loadSchema(config),
    degraded: false,
  };
};

// A homepage that cannot be read is no change by itself, so its page is kept. A
// run made meanwhile records none, and the file coming back then regenerates.
const isUnchanged = (last: Snapshot | undefined, next: Snapshot): boolean => {
  return (
    last?.hash === next.hash &&
    last.fingerprint === next.fingerprint &&
    (next.homepageHash === undefined || next.homepageHash === last.homepageHash)
  );
};

const readConfigFilepath = async (
  id: Maybe<string>,
): Promise<string | undefined> => {
  try {
    return getConfigFilepath(await loadConfiguration(id));
  } catch {
    return undefined;
  }
};

const logStale = (stale: string[]): void => {
  if (stale.length === 0) return;
  const shown = stale.slice(0, MAX_LISTED_STALE).join(", ");
  const more =
    stale.length > MAX_LISTED_STALE
      ? ` and ${stale.length - MAX_LISTED_STALE} more`
      : "";
  log(
    `The output adapter has no removeFile: these pages are stale and were not removed: ${shown}${more}.`,
    LogLevel.warn,
  );
};

const allLocalPaths = (inputs: WatchInputs): string[] => {
  return [
    ...inputs.files.map(({ path }) => {
      return path;
    }),
    ...inputs.restart,
  ];
};

const logStartup = (inputs: WatchInputs, intervalSec: number): void => {
  const polled = inputs.polled.map(({ pointer }) => {
    return maskPointer(pointer);
  });
  const parts = [
    `${inputs.files.length + inputs.globs.length} local input(s)`,
    ...(polled.length > 0
      ? [`polling every ${intervalSec}s: ${polled.join(", ")}`]
      : []),
  ];
  log(`Watching for changes (${parts.join("; ")}). Press Ctrl+C to stop.`);
};

/**
 * Starts a watch session: runs the generation once, then again whenever an
 * input changes.
 *
 * Every run goes through a fresh staging adapter and reaches the output only
 * when it succeeded, so a failing run keeps the last good pages. Runs report no
 * telemetry; the session sends one config event and one generate event.
 *
 * @param params - Configuration, flags and callbacks.
 * @returns A handle to stop the session.
 * @throws When the first run fails, or the poll interval is below the minimum.
 */
export const startWatchSession = async (
  params: WatchSessionParams,
): Promise<WatchSession> => {
  const intervalSec = params.intervalSec ?? DEFAULT_POLL_INTERVAL_SEC;
  if (intervalSec < MIN_POLL_INTERVAL_SEC) {
    throw new Error(
      `Watch interval must be at least ${MIN_POLL_INTERVAL_SEC} seconds, got ${intervalSec}.`,
    );
  }

  const state: SessionState = {
    previousPaths: new Set(),
    restartRequested: new Set(),
    loaded: new Map(),
    held: [],
  };
  const configFilepath = await readConfigFilepath(params.id);
  const earlyPaths = [
    ...(configFilepath ? [configFilepath] : []),
    ...(params.watchPaths ?? []).map((path) => {
      return resolve(path);
    }),
  ];
  if (earlyPaths.length > 0) params.onWatchPaths?.(earlyPaths);
  // The configuration is read before the other inputs are known.
  state.loaded = readInputState(
    resolveWatchInputs(
      {},
      { configFilepath, extraRestartPaths: params.watchPaths },
    ),
  );

  const generate = async (
    config: Options,
    schema: GraphQLSchema,
    snapshot: Snapshot,
    reasons: string[],
  ): Promise<WatchRunInfo> => {
    const staging = createStagingAdapter(
      config.outputAdapter ?? { ...fsOutputAdapter },
      { previousPaths: state.previousPaths },
    );
    const outcome = await generateDocFromSchema({
      ...config,
      outputAdapter: staging.adapter,
      preloadedSchema: schema,
      loggerModule: params.loggerModule,
    });
    const info: WatchRunInfo = {
      reasons,
      skipped: outcome.skipped,
      pages: outcome.pages,
      written: 0,
      removed: 0,
      outputDir: config.outputDir,
    };
    // Never prune after a failed load, a run without pages or an empty schema.
    if (outcome.noSchema) throw new Error("Cannot load the GraphQL schema.");
    if (outcome.skipped) {
      // M2: a run skipped because nothing changed is normal, not an error.
      // Record the snapshot so the next run compares against it, and do not
      // log the spurious "generated no page" warning.
      state.last = snapshot;
      return info;
    }
    if (outcome.pages === 0) {
      // Distinguish from a normal skip: the run went through generation but
      // produced zero pages, which may indicate a misconfiguration.
      log("The run generated no page: the output was left as it is.", "warn");
      return info;
    }
    const flushed = await staging.flush();
    info.written = flushed.written.length;
    info.removed = flushed.removed.length;
    log(
      `Output updated: ${info.written} file(s) written, ${info.removed} removed.`,
    );
    logStale(flushed.stale);
    if (outcome.postError === undefined) {
      state.previousPaths = staging.writtenPaths();
      state.last = snapshot;
    }
    return info;
  };

  // Assigned below: runs bind the inputs they resolved, binding creates the
  // scheduler triggers that start runs.
  let bind: (
    config: Options,
    inputs: WatchInputs,
    hasher: SchemaHasher,
    poll: boolean,
  ) => void = () => {
    return undefined;
  };

  const runOnce = async (
    reasons: string[],
    first: boolean,
  ): Promise<WatchRunInfo> => {
    const config = await sessionConfig(params, first);
    state.config = config;
    // The hasher follows the configured diff module and schema location;
    // re-resolve it when either changes.
    const hasherKey = safeSerialize([config.diffMethod, config.schemaLocation]);
    if (state.hasher === undefined || state.hasherKey !== hasherKey) {
      // L7: pass the same core diff options `checkSchemaChanges` will use later in
      // the run, so the diff module's validation cache key matches and
      // `validateOptions` runs once per (module, method, options) tuple.
      // `buildConfig` always resolves `isDefaultTmpDir`, so it is passed
      // through as-is.
      state.hasher = await resolveSchemaHasher(config.diffMethod, {
        isDefaultTmpDir: config.isDefaultTmpDir,
        schemaLocation: config.schemaLocation,
      });
      state.hasherKey = hasherKey;
    }
    const hasher = state.hasher;
    const inputs = resolveWatchInputs(config, {
      configFilepath,
      extraRestartPaths: params.watchPaths,
    });
    params.onWatchPaths?.(allLocalPaths(inputs));
    // Bind before loading: a save made during the run must be seen, and inputs
    // added by a config edit are watched even if the run fails. The first run
    // starts polling later, from the hash of what it generated.
    if (first) {
      state.firstInputs = inputs;
      state.loaded = new Map([...readInputState(inputs), ...state.loaded]);
    }
    bind(config, inputs, hasher, !first);

    const { schema, degraded } = await resolveSchema({
      config,
      inputs,
      reasons,
      first,
      preloaded: state.preloaded,
    });
    state.preloaded = undefined;

    const snapshot: Snapshot = {
      hash: degraded ? DEGRADED_HASH : hasher(schema),
      fingerprint: fingerprintOf(config),
      homepageHash: await hashHomepage(config.homepageLocation),
      hasherKey,
    };
    if (!first && isUnchanged(state.last, snapshot)) {
      log("No schema or configuration change: nothing to regenerate.");
      return {
        reasons,
        skipped: true,
        pages: 0,
        written: 0,
        removed: 0,
        outputDir: config.outputDir,
      };
    }
    const info = await generate(config, schema, snapshot, reasons);
    if (first) {
      bind(config, inputs, hasher, true);
      logStartup(inputs, intervalSec);
    }
    return info;
  };

  const report = (info: WatchRunInfo): void => {
    try {
      params.onAfterRun?.(info);
    } catch (error) {
      log(`onAfterRun failed: ${errorMessage(error)}`, LogLevel.warn);
    }
  };

  const scheduler: Scheduler = createScheduler({
    run: async (reasons) => {
      state.lease?.pause();
      try {
        report(await runOnce(reasons, false));
      } catch (error) {
        log(
          `Watch run failed, keeping the last generated documentation: ${errorMessage(error)}`,
          LogLevel.error,
        );
        report({
          reasons,
          skipped: false,
          pages: 0,
          written: 0,
          removed: 0,
          error,
        });
      } finally {
        state.lease?.resume();
      }
    },
  });

  const restartScheduler: Scheduler = createScheduler({
    run: (paths) => {
      const changed = [...new Set(paths)].filter((path) => {
        return !state.restartRequested.has(path);
      });
      for (const path of changed) state.restartRequested.add(path);
      if (changed.length === 0) return;
      if (params.onRestartRequired) {
        params.onRestartRequired(changed);
      } else {
        log(
          `${changed.join(", ")} changed: restart to apply the change.`,
          LogLevel.warn,
        );
      }
    },
  });

  const bindPoller = (
    inputs: WatchInputs,
    config: Options,
    hasher: SchemaHasher,
  ): void => {
    const key =
      inputs.polled.length > 0
        ? fingerprintConfig({
            pointers: inputs.polled,
            loaders: config.loaders,
            intervalSec,
            // The poller hashes schemas with the hasher resolved from
            // `diffMethod`: a config edit that changes it must re-bind the
            // poller with the new hasher.
            diffMethod: config.diffMethod,
          })
        : undefined;
    if (key === state.pollKey) return;
    state.lease?.release();
    state.lease = undefined;
    state.pollKey = key;
    if (key === undefined) return;
    // L10: seed the poller with the last run's hash only when that hash was
    // produced by the same hasher (same `diffMethod` and `schemaLocation`). On
    // a re-bind caused by either changing, the stored hash comes from the old
    // hasher algorithm — seeding it would compare apples to oranges and fire a
    // spurious change on the first poll — so the poller starts fresh.
    const hasherKey = safeSerialize([config.diffMethod, config.schemaLocation]);
    const initialHash =
      state.last?.hasherKey === hasherKey ? state.last.hash : undefined;
    state.lease = leasePoller(
      key,
      (notify) => {
        return createPoller({
          pointers: inputs.polled,
          intervalSec,
          initialHash,
          load: async () => {
            return loadSchema(state.config ?? config);
          },
          hash: hasher,
          onChange: notify,
          onStateChange: (kind, error, info) => {
            log(
              kind === "down"
                ? pollerDownMessage(error, info)
                : "The remote schema is reachable again.",
              kind === "down" ? LogLevel.warn : LogLevel.info,
            );
          },
          onNotice: (message) => {
            log(maskUrlsInText(message), LogLevel.warn);
          },
        });
      },
      (schema) => {
        state.preloaded = schema;
        scheduler.trigger(POLL_REASON);
      },
    );
  };

  // A run must not start while the first one is in progress.
  const whenStarted = (action: () => void): void => {
    if (state.held) state.held.push(action);
    else action();
  };
  const onInputChange = (path: string): void => {
    whenStarted(() => {
      scheduler.trigger(path);
    });
  };
  // A save that left the content as it was must not restart. During the first
  // run, the content is read at once: the run may load it before it is changed
  // back, which the comparison of `releaseHeld` cannot see.
  const onRestartChange = (path: string): void => {
    if (state.held) {
      const content = contentState(path);
      if (content === undefined || content === state.loaded.get(path)) return;
    }
    whenStarted(() => {
      restartScheduler.trigger(path);
    });
  };

  bind = (config, inputs, hasher, poll): void => {
    // Bind the poller even when the watched inputs are unchanged: a config
    // edit can change `diffMethod` (hence the hasher) without touching the
    // inputs, and the poller must pick up the new hasher. bindPoller keeps
    // its own fingerprint key and no-ops when nothing it depends on changed.
    if (poll) bindPoller(inputs, config, hasher);
    const key = safeSerialize(inputs);
    if (key === state.inputsKey) return;
    state.inputsKey = key;
    state.watcher?.close();
    state.restartWatcher?.close();
    state.watcher = createFileWatcher({
      files: inputs.files,
      globs: inputs.globs,
      exclude: inputs.exclude,
      onChange: (paths) => {
        for (const path of paths) onInputChange(path);
      },
    });
    state.restartWatcher =
      inputs.restart.length > 0
        ? createFileWatcher({
            files: inputs.restart.map((path) => {
              return { path };
            }),
            globs: [],
            exclude: [],
            onChange: (paths) => {
              for (const path of paths) onRestartChange(path);
            },
          })
        : undefined;
  };

  const stopWatching = (): void => {
    state.watcher?.close();
    state.restartWatcher?.close();
    state.lease?.release();
  };

  // A file watcher drops the saves made just after it starts: compare the
  // inputs with what the first run loaded, then handle the held changes.
  const releaseHeld = (): void => {
    const held = state.held ?? [];
    state.held = undefined;
    for (const action of held) action();
    const inputs = state.firstInputs;
    if (!inputs) return;
    for (const path of changedInputs(state.loaded, readInputState(inputs))) {
      if (inputs.restart.includes(path)) onRestartChange(path);
      else onInputChange(path);
    }
  };

  try {
    report(await runOnce([INITIAL_REASON], true));
  } catch (error) {
    stopWatching();
    throw error;
  }
  releaseHeld();

  let closing: Promise<void> | undefined;
  const close = async (): Promise<void> => {
    closing ??= (async (): Promise<void> => {
      stopWatching();
      await scheduler.close();
      await restartScheduler.close();
    })();
    await closing;
  };

  params.signal?.addEventListener("abort", () => {
    void close();
  });
  if (params.signal?.aborted) await close();

  return { close };
};
