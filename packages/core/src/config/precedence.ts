/**
 * Precedence between the sources of an option value.
 *
 * @packageDocumentation
 */

import type { Maybe } from "@graphql-markdown/types";

/** Shallow copy of an array or object, so a change cannot reach the source. */
const shallowCopy = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return [...value] as T;
  }
  return value && typeof value === "object" ? { ...value } : value;
};

/**
 * Picks the value of an option by precedence: CLI, then config file, then
 * default. Only `null` and `undefined` count as unset, so `false` and `""` are
 * kept. An array or object is returned as a shallow copy.
 *
 * @param cliValue - The value set on the command line
 * @param configValue - The value set in the configuration
 * @param defaultValue - The value used when neither source sets one
 * @returns The first set value, or `undefined` when none is set
 */
export const resolveOption = <T>(
  cliValue: Maybe<T>,
  configValue: Maybe<T>,
  defaultValue?: Maybe<T>,
): NonNullable<T> | undefined => {
  return shallowCopy(cliValue ?? configValue ?? defaultValue ?? undefined);
};

/**
 * Resolves a boolean option that defaults to `true` and can only be turned off,
 * either via a CLI negation flag (e.g. `--noParentType`) or an explicit `false`
 * in the config file.
 *
 * @param cliNegated - the CLI negation flag value (e.g. `cliOpts.noParentType`)
 * @param configValue - the corresponding config file option value
 * @param defaultValue - the value used when neither source turns the option off
 * @returns the resolved boolean value
 */
export const resolveNegatableOption = (
  cliNegated: Maybe<boolean>,
  configValue: Maybe<boolean>,
  defaultValue: boolean,
): boolean => {
  if (cliNegated === true) {
    return false;
  }
  return typeof configValue === "boolean" ? configValue : defaultValue;
};
