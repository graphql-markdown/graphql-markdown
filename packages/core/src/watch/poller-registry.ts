/**
 * Shares one poller between sessions that watch the same remote schema.
 *
 * @module watch/poller-registry
 */
import type { GraphQLSchema } from "graphql";

import type { Poller } from "./poller.ts";

type Listener = (schema: GraphQLSchema) => void;

interface Entry {
  poller: Poller;
  listeners: Set<Listener>;
  /** Sessions that currently hold the poller paused. */
  pauses: number;
}

/** Handle on a shared poller, scoped to one session. */
export interface PollerLease {
  /** Pauses polling while this session runs; the poller resumes when every holder resumed. */
  pause: () => void;
  resume: () => void;
  /** Stops listening; the poller closes with its last lease. */
  release: () => void;
}

const entries = new Map<string, Entry>();

const acquire = (key: string, create: (notify: Listener) => Poller): Entry => {
  const existing = entries.get(key);
  if (existing) return existing;
  const listeners = new Set<Listener>();
  const entry: Entry = {
    poller: create((schema) => {
      for (const listener of listeners) listener(schema);
    }),
    listeners,
    pauses: 0,
  };
  entries.set(key, entry);
  return entry;
};

/**
 * Leases the poller registered under `key`, creating it on first use.
 *
 * @param key - Identity of the polled endpoint (pointers, loaders, interval).
 * @param create - Builds the poller, given the callback to call on a change.
 * @param listener - Called with the new schema when the endpoint changed.
 * @returns The lease of this session.
 */
export const leasePoller = (
  key: string,
  create: (notify: Listener) => Poller,
  listener: Listener,
): PollerLease => {
  const entry = acquire(key, create);
  entry.listeners.add(listener);
  let paused = false;
  let released = false;

  const resume = (): void => {
    if (!paused) return;
    paused = false;
    entry.pauses -= 1;
    if (entry.pauses === 0 && !released) entry.poller.resume();
  };

  return {
    pause: (): void => {
      if (paused || released) return;
      paused = true;
      entry.pauses += 1;
      if (entry.pauses === 1) entry.poller.pause();
    },
    resume,
    release: (): void => {
      if (released) return;
      resume();
      released = true;
      entry.listeners.delete(listener);
      if (entry.listeners.size === 0) {
        entry.poller.close();
        entries.delete(key);
      }
    },
  };
};
