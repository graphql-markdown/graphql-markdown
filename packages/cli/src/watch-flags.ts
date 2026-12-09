/**
 * Parsing and validation of the `--watch*` flags.
 *
 * @module watch-flags
 */
// @ts-expect-error TS1479
import { InvalidArgumentError } from "commander";

import type { CliOptions } from "@graphql-markdown/types";
import { MIN_POLL_INTERVAL_SEC } from "@graphql-markdown/core";

import { usesConfigFlag } from "./print-config";

/**
 * Parses the value of `--watch-interval`.
 *
 * @param value - Raw flag value, in seconds.
 * @returns The interval as a number.
 * @throws When the value is not a number.
 */
export const parseWatchInterval = (value: string): number => {
  const seconds = Number(value);
  if (value.trim() === "" || !Number.isFinite(seconds)) {
    throw new InvalidArgumentError(
      `--watch-interval expects a number of seconds, got "${value}".`,
    );
  }
  return seconds;
};

/**
 * Checks that the `--watch*` flags are used together correctly.
 *
 * @param cliOptions - Options parsed from the command line.
 * @throws When `--watch-interval` or `--watch-clean` is used without `--watch`,
 *   when `--watch` is combined with `--print-config` or `--config`, or when the interval is too short.
 */
export const assertWatchFlags = (cliOptions: CliOptions): void => {
  const { watch, watchInterval, watchClean, printConfig } = cliOptions;
  if (watch !== true) {
    if (watchInterval !== undefined) {
      throw new Error("--watch-interval requires --watch.");
    }
    if (watchClean === true) {
      throw new Error("--watch-clean requires --watch.");
    }
    return;
  }
  if (printConfig === true) {
    throw new Error("--watch cannot be used with --print-config.");
  }
  if (usesConfigFlag(cliOptions)) {
    throw new Error("--watch cannot be used with --config.");
  }
  if (
    watchInterval !== undefined &&
    (Number.isNaN(watchInterval) || watchInterval < MIN_POLL_INTERVAL_SEC)
  ) {
    throw new Error(
      `--watch-interval must be at least ${MIN_POLL_INTERVAL_SEC} seconds, got ${watchInterval}.`,
    );
  }
};
