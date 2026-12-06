/**
 * Interval poller for schema pointers that cannot be watched on disk.
 *
 * @module watch/poller
 */
import type { GraphQLSchema } from "graphql";

import type { PolledPointer } from "./inputs.ts";

const MS_PER_SECOND = 1000;
/** Default seconds between two polls of a remote schema. */
export const DEFAULT_POLL_INTERVAL_SEC = 60;
/** Shortest interval accepted, to keep load on remote endpoints reasonable. */
export const MIN_POLL_INTERVAL_SEC = 20;
/** Shortest interval for `github:` pointers, because of GitHub's rate limits. */
const GITHUB_POLL_INTERVAL_SEC = 60;
/** Longest wait between retries of a failing endpoint (unless the interval is longer). */
const MAX_BACKOFF_MS = 300_000;
/** Random spread applied to retry delays (±20%), so pollers don't retry in step. */
const JITTER = 0.2;
/** Default time allowed for one schema load before it counts as a failure. */
const DEFAULT_LOAD_TIMEOUT_MS = 10_000;

export type PollerState = "down" | "up";

/**
 * What a failed poll most likely means, for the message shown to the user.
 * - `auth`: 401/403, the credentials or headers are missing or rejected.
 * - `not-found`: 404, the URL or path is wrong. GitHub also answers 404 for a
 *   private repository the token cannot read, hence `gitHost`.
 */
export type PollerFailureHint = "auth" | "not-found";

export interface PollerStateInfo {
  /** Absent when the failure is not an HTTP status we can explain. */
  hint?: PollerFailureHint;
  /** `true` when a `github:` or `git:` pointer is polled (404 may mean no access). */
  gitHost: boolean;
}

export interface PollerOptions {
  pointers: PolledPointer[];
  /** Seconds between polls; defaults to {@link DEFAULT_POLL_INTERVAL_SEC}. */
  intervalSec?: number;
  /** Loads the schema through the regular pipeline. */
  load: (signal: AbortSignal) => Promise<GraphQLSchema>;
  /** Stable hash of a schema (directives included, definition order kept). */
  hash: (schema: GraphQLSchema) => Promise<string> | string;
  /**
   * Hash of the schema the first run generated from. Without it, the first
   * poll only records a hash, so a change made before that poll goes unseen.
   */
  initialHash?: string;
  onChange: (schema: GraphQLSchema) => void;
  onStateChange?: (
    state: PollerState,
    error?: unknown,
    info?: PollerStateInfo,
  ) => void;
  onNotice?: (message: string) => void;
  /** Per-load timeout, 10 s by default. */
  timeoutMs?: number;
  /** Random source in [0, 1), for jitter. */
  random?: () => number;
}

export interface Poller {
  close: () => void;
  pause: () => void;
  resume: () => void;
}

const HTTP_STATUS_IN_MESSAGE = /\b(401|403|404)\b/;
const HINT_BY_STATUS: Record<number, PollerFailureHint> = {
  401: "auth",
  403: "auth",
  404: "not-found",
};

const errorField = (error: unknown, field: string): unknown => {
  return error && typeof error === "object"
    ? (error as Record<string, unknown>)[field]
    : undefined;
};

// Loaders expose the HTTP status in different ways: as a field, or only in
// the message. A status field wins over the message.
const failureHint = (error: unknown): PollerFailureHint | undefined => {
  const status = errorField(error, "status") ?? errorField(error, "statusCode");
  if (typeof status === "number") return HINT_BY_STATUS[status];
  const message = error instanceof Error ? error.message : String(error);
  const match = HTTP_STATUS_IN_MESSAGE.exec(message);
  return match ? HINT_BY_STATUS[Number(match[1])] : undefined;
};

const retryAfterMs = (error: unknown): number => {
  const value = errorField(error, "retryAfterSec");
  return typeof value === "number" && value > 0
    ? value * MS_PER_SECOND
    : 0;
};

const effectiveIntervalSec = (
  intervalSec: number,
  pointers: PolledPointer[],
  onNotice?: (message: string) => void,
): number => {
  if (intervalSec < MIN_POLL_INTERVAL_SEC) {
    throw new Error(
      `Watch interval must be at least ${MIN_POLL_INTERVAL_SEC} seconds, got ${intervalSec}.`,
    );
  }
  const hasGithub = pointers.some(({ kind }) => {
    return kind === "github";
  });
  if (hasGithub && intervalSec < GITHUB_POLL_INTERVAL_SEC) {
    onNotice?.(
      `github: pointers are polled at most every ${GITHUB_POLL_INTERVAL_SEC} seconds; raising the interval from ${intervalSec}.`,
    );
    return GITHUB_POLL_INTERVAL_SEC;
  }
  return intervalSec;
};

const withTimeout = async <T>(
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`Schema load timed out after ${timeoutMs} ms`);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });
  try {
    return await Promise.race([work(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Starts polling.
 *
 * @param options - Pointers, loader, hash and callbacks.
 * @returns Handle with `close`, `pause` and `resume`.
 * @throws When `intervalSec` is below the minimum.
 */
export const createPoller = (options: PollerOptions): Poller => {
  const {
    load,
    hash,
    onChange,
    onStateChange,
    timeoutMs = DEFAULT_LOAD_TIMEOUT_MS,
  } = options;
  const random = options.random ?? Math.random;
  const baseMs =
    effectiveIntervalSec(
      options.intervalSec ?? DEFAULT_POLL_INTERVAL_SEC,
      options.pointers,
      options.onNotice,
    ) * MS_PER_SECOND;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastHash: string | undefined = options.initialHash;
  let failures = 0;
  let down = false;
  let loading = false;
  let paused = false;
  let closed = false;
  let tick: () => Promise<void> = async () => {
    return undefined;
  };

  const schedule = (delayMs: number): void => {
    clearTimeout(timer);
    timer =
      closed || paused
        ? undefined
        : setTimeout(() => {
            return void tick();
          }, delayMs);
  };

  const backoffMs = (error: unknown): number => {
    const jitter = 1 + (random() * 2 - 1) * JITTER;
    // The cap never drops below the interval: a failing endpoint must not be
    // polled more often than a healthy one.
    const delay = Math.min(
      baseMs * 2 ** failures * jitter,
      Math.max(MAX_BACKOFF_MS, baseMs),
    );
    return Math.max(delay, retryAfterMs(error));
  };

  const succeed = async (schema: GraphQLSchema): Promise<void> => {
    const next = await hash(schema);
    failures = 0;
    if (down) {
      down = false;
      onStateChange?.("up");
    }
    const changed = lastHash !== undefined && lastHash !== next;
    lastHash = next;
    if (changed && !closed) onChange(schema);
  };

  const gitHost = options.pointers.some(({ kind }) => {
    return kind === "github" || kind === "git";
  });

  const fail = (error: unknown): number => {
    failures += 1;
    if (!down) {
      down = true;
      const hint = failureHint(error);
      onStateChange?.("down", error, {
        ...(hint ? { hint } : {}),
        gitHost,
      });
    }
    return backoffMs(error);
  };

  tick = async (): Promise<void> => {
    timer = undefined;
    if (closed || paused) return;
    if (loading) {
      schedule(baseMs);
      return;
    }
    loading = true;
    let next = baseMs;
    try {
      await succeed(await withTimeout(load, timeoutMs));
    } catch (error) {
      next = fail(error);
    } finally {
      loading = false;
    }
    schedule(next);
  };

  schedule(baseMs);

  return {
    close: (): void => {
      closed = true;
      clearTimeout(timer);
      timer = undefined;
    },
    pause: (): void => {
      paused = true;
      clearTimeout(timer);
      timer = undefined;
    },
    resume: (): void => {
      if (!paused) return;
      paused = false;
      if (!loading) schedule(baseMs);
    },
  };
};
