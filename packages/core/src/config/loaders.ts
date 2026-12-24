/**
 * The `loaders` option.
 *
 * @packageDocumentation
 */

import type {
  ConfigOptions,
  LoaderOption,
  Maybe,
} from "@graphql-markdown/types";
import {
  validateModuleSpecifier,
  validateModuleSpecifierScheme,
} from "./validation.ts";
import { isUntrustedValue } from "./trust.ts";

/** Prefix of the option name reported for each loader entry. */
const LOADERS_OPTION_PREFIX = "loaders.";

/**
 * Validates every module specifier of a `loaders` option, whether declared as
 * a plain package name or as a `{ module, options }` object.
 *
 * A configuration file is untrusted runtime JavaScript: values the types
 * cannot express are left to the downstream loader resolution, which reports
 * them, and only string specifiers are validated here.
 *
 * @param loaders - The `loaders` option to validate.
 * @param validate - The specifier check to apply: {@link validateModuleSpecifier}
 *   at the config parsing boundary (the default), or
 *   {@link validateModuleSpecifierScheme} at an import site.
 * @throws Error when a loader specifier is rejected by `validate`.
 */
export const validateLoadersSpecifiers = (
  loaders: Maybe<LoaderOption>,
  validate: (
    specifier: string,
    option: string,
  ) => void = validateModuleSpecifier,
): void => {
  if (typeof loaders !== "object" || loaders === null) {
    return;
  }
  for (const [className, loader] of Object.entries(loaders)) {
    const option = `${LOADERS_OPTION_PREFIX}${className}`;
    // A configuration file is untrusted runtime JavaScript: guard against
    // values the types cannot express (null, numbers...).
    const candidate: unknown = loader;
    if (typeof candidate === "string") {
      validate(candidate, option);
    } else if (typeof candidate === "object" && candidate !== null) {
      const module = (candidate as { module?: unknown }).module;
      if (typeof module === "string") {
        validate(module, option);
      }
    }
  }
};

/**
 * Reads the entry of a `loaders` option for a key, ignoring inherited keys.
 *
 * @internal
 */
const getLoaderEntry = (loaders: unknown, key: string): unknown => {
  return typeof loaders === "object" &&
    loaders !== null &&
    Object.hasOwn(loaders, key)
    ? (loaders as Record<string, unknown>)[key]
    : undefined;
};

/**
 * Reads the specifier of a `loaders` entry (a string, or an object `module`).
 *
 * @internal
 */
const getLoaderSpecifier = (entry: unknown): unknown => {
  return typeof entry === "object" && entry !== null
    ? (entry as { module?: unknown }).module
    : entry;
};

/**
 * Validates every loader specifier. Trust is decided per loader key (see
 * {@link isUntrustedValue}): a key the options passed to `buildConfig` define
 * without their own `module` (e.g. only `options`) does not make the specifier
 * trusted.
 *
 * @internal
 */
export const validateConfigLoaders = (
  loaders: ConfigOptions["loaders"],
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): void => {
  validateLoadersSpecifiers(loaders, (specifier, option) => {
    const key = option.slice(LOADERS_OPTION_PREFIX.length);
    const untrusted = isUntrustedValue({
      effective: specifier,
      configFile: getLoaderSpecifier(
        getLoaderEntry(configFileOpts?.loaders, key),
      ),
      dataFile: getLoaderEntry(graphqlConfigOpts?.loaders, key),
    });
    (untrusted ? validateModuleSpecifier : validateModuleSpecifierScheme)(
      specifier,
      option,
    );
  });
};
