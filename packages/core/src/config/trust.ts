/**
 * The one rule telling which configuration values are untrusted.
 *
 * CLI flags, JS config files and entry-point defaults are code: their values
 * are trusted, and only get scheme validation. The GraphQL Config data file
 * (`.graphqlrc.yml`) is data, which must not be able to make `import()` or a
 * file read reach outside the project. Each import site still validates schemes,
 * for programmatic use that bypasses `buildConfig`.
 *
 * @packageDocumentation
 */

import type { CliOptions, ConfigOptions, Maybe } from "@graphql-markdown/types";
import {
  validateModuleSpecifier,
  validateModuleSpecifierScheme,
} from "./validation.ts";

/** A value and what each source provides for it. */
export interface ValueSources {
  /** The value used, after merging the sources. */
  effective: unknown;
  /** What the CLI flag provides, when the option has one. */
  cli?: unknown;
  /** What the JS config file provides for this exact value. */
  configFile: unknown;
  /**
   * What the data file provides for the option holding the value. Only its
   * presence matters: the value itself may have been merged under a trusted
   * object.
   */
  dataFile: unknown;
}

/**
 * Tells whether a value comes from untrusted data: the data file provides the
 * option, no CLI flag overrides it, and the trusted config file does not itself
 * provide that exact value.
 *
 * @param sources - The effective value and what each source provides.
 * @returns `true` when the value must get the strict checks.
 */
export const isUntrustedValue = ({
  effective,
  cli,
  configFile,
  dataFile,
}: ValueSources): boolean => {
  // A `null` CLI value sets nothing: the options fall back with `??`.
  const isCliUnset = cli === undefined || cli === null;
  return isCliUnset && dataFile !== undefined && effective !== configFile;
};

/**
 * Validates a string `formatter` specifier according to its source trust.
 *
 * @internal
 */
export const validateFormatterSpecifier = (
  formatter: unknown,
  cliOpts: CliOptions,
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): void => {
  if (typeof formatter !== "string") {
    return;
  }
  if (
    isUntrustedValue({
      effective: formatter,
      cli: cliOpts.formatter,
      configFile: configFileOpts?.formatter,
      dataFile: graphqlConfigOpts?.formatter,
    })
  ) {
    validateModuleSpecifier(formatter, "formatter");
  } else {
    validateModuleSpecifierScheme(formatter, "formatter");
  }
};

/**
 * Reads the `module` specifier of a `diffMethod` option, if it is an object.
 *
 * @internal
 */
const getDiffModuleSpecifier = (diffMethod: unknown): unknown => {
  return typeof diffMethod === "object" && diffMethod !== null
    ? (diffMethod as { module?: unknown }).module
    : undefined;
};

/**
 * Tells whether the effective `diffMethod.module` comes from untrusted data
 * (see {@link isUntrustedValue}).
 *
 * @internal
 */
export const isUntrustedDiffMethod = (
  cliOpts: CliOptions,
  config: ConfigOptions,
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): boolean => {
  return isUntrustedValue({
    effective: getDiffModuleSpecifier(config.diffMethod),
    cli: cliOpts.diff,
    configFile: getDiffModuleSpecifier(configFileOpts?.diffMethod),
    dataFile: graphqlConfigOpts?.diffMethod,
  });
};

/**
 * Tells whether the effective `changelog` option carries untrusted data. Trust
 * is decided per security-sensitive field (`file`, `diff.module`, see
 * {@link isUntrustedValue}), and one untrusted field makes the whole option
 * untrusted.
 *
 * @internal
 */
export const isUntrustedChangelog = (
  config: ConfigOptions,
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): boolean => {
  const effective = config.changelog;
  const trusted = configFileOpts?.changelog;
  const dataFile = graphqlConfigOpts?.changelog;
  return (
    isUntrustedValue({
      effective: effective?.file,
      configFile: trusted?.file,
      dataFile,
    }) ||
    isUntrustedValue({
      effective: getDiffModuleSpecifier(effective?.diff),
      configFile: getDiffModuleSpecifier(trusted?.diff),
      dataFile,
    })
  );
};
