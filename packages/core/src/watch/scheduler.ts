/**
 * Debounced, serialised run scheduler.
 *
 * The printer and the event emitter are process singletons, so every
 * scheduler shares one lock: two runs never overlap, whoever started them.
 *
 * @module watch/scheduler
 */
import { maskUrlsInText } from "@graphql-markdown/utils";
import { log } from "@graphql-markdown/logger";

/** Quiet time after the last change before a run starts, so one save triggers one run. */
const DEFAULT_DEBOUNCE_MS = 200;

export interface SchedulerOptions {
  debounceMs?: number;
  run: (reasons: string[]) => Promise<void> | void;
  onError?: (error: unknown) => void;
}

export interface Scheduler {
  trigger: (reason: string) => void;
  close: () => Promise<void>;
}

let processLock: Promise<void> = Promise.resolve();

const defaultOnError = (error: unknown): void => {
  const message = error instanceof Error ? error.message : String(error);
  log(`Watch run failed: ${maskUrlsInText(message)}`, "error");
};

/**
 * Creates a scheduler.
 *
 * @param options - Debounce delay, run callback and error callback.
 * @returns `trigger` to request a run and `close` to stop and drain.
 */
export const createScheduler = ({
  debounceMs = DEFAULT_DEBOUNCE_MS,
  run,
  onError = defaultOnError,
}: SchedulerOptions): Scheduler => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reasons: string[] = [];
  let current: Promise<void> | undefined;
  let rerun = false;
  let closed = false;

  // A finished run may have queued a rerun, so wait until none is left.
  const drain = async (): Promise<void> => {
    if (!current) return;
    await current;
    return drain();
  };

  const execute = async (batch: string[]): Promise<void> => {
    const previous = processLock;
    let release!: () => void;
    processLock = new Promise<void>((done) => {
      release = done;
    });
    await previous;
    try {
      await run(batch);
    } catch (error) {
      try {
        onError(error);
      } catch {
        // an error handler must never break the loop
      }
    } finally {
      release();
    }
  };

  const start = (): void => {
    const batch = reasons;
    reasons = [];
    current = execute(batch).then(() => {
      current = undefined;
      if (rerun && !closed) {
        rerun = false;
        start();
      }
    });
  };

  const fire = (): void => {
    timer = undefined;
    if (current) {
      rerun = true;
    } else {
      start();
    }
  };

  return {
    trigger: (reason: string): void => {
      if (closed) return;
      reasons.push(reason);
      clearTimeout(timer);
      timer = setTimeout(fire, debounceMs);
    },
    close: async (): Promise<void> => {
      closed = true;
      clearTimeout(timer);
      timer = undefined;
      await drain();
    },
  };
};
