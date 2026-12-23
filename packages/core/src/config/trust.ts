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
  return (
    cli === undefined && dataFile !== undefined && effective !== configFile
  );
};
