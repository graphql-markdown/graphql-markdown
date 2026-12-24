/**
 * Configuration management for GraphQL Markdown.
 *
 * This module handles all aspects of configuration including:
 * - Loading and merging configuration from multiple sources
 * - Validating configuration values
 * - Providing defaults for missing options
 * - Processing special configuration options (directives, deprecated items, etc)
 *
 * The configuration follows this precedence (highest to lowest):
 * 1. CLI arguments
 * 2. Config file options
 * 3. GraphQL Config options
 * 4. Default values
 *
 * @packageDocumentation
 */

import { join } from "node:path";
import { deepmerge } from "@fastify/deepmerge";
import type {
  CliOptions,
  ConfigOptions,
  Maybe,
  Options,
  Pointer,
} from "@graphql-markdown/types";
import { getDefaultDiffDir } from "@graphql-markdown/utils";
import { getChangelogOption } from "../changelog/index.ts";
import { loadConfiguration } from "./graphql-config.ts";
import { reportTelemetry, resolveTelemetryContext } from "../telemetry.ts";
import type { BuildConfigContext, TelemetryReport } from "../telemetry.ts";
import { DEFAULT_OPTIONS } from "./defaults.ts";
import { assertSupportedOptions } from "./supported-options.ts";
import { getVisibilityDirectives } from "./directives.ts";
import { resolveDiffMethodOption } from "./diff-method.ts";
import { validateConfigLoaders } from "./loaders.ts";
import { getDocOptions } from "./doc-options.ts";
import { getPrintTypeOptions } from "./print-type-options.ts";
import { getDecoratorsOption } from "./decorators.ts";
import { resolveGroupByDirective } from "./group-by-directive.ts";
import { parseHomepageOption } from "./homepage.ts";
import { validateFormatterSpecifier, isUntrustedChangelog } from "./trust.ts";
import { resolveOption } from "./precedence.ts";

// Re-exported: these live in their own modules but remain part of this
// module's public surface.
export {
  validateModuleSpecifier,
  validateModuleSpecifierScheme,
} from "./validation.ts";
export {
  TypeHierarchy,
  DiffMethod,
  DeprecatedOption,
  DOCS_URL,
  PACKAGE_NAME,
  ASSET_HOMEPAGE_LOCATION,
  DEFAULT_HIERARCHY,
  DEFAULT_OPTIONS,
} from "./defaults.ts";
export { assertSupportedOptions } from "./supported-options.ts";
export {
  getDocDirective,
  getOnlyDocDirectives,
  getSkipDocDirectives,
  getVisibilityDirectives,
} from "./directives.ts";
export { getForcedDiffMethod, getDiffMethod } from "./diff-method.ts";
export { validateLoadersSpecifiers } from "./loaders.ts";
export { getDocOptions } from "./doc-options.ts";
export { getTypeHierarchyOption } from "./print-type-options.ts";
export { getDecoratorsOption } from "./decorators.ts";
export {
  parseDeprecatedDocOptions,
  parseDeprecatedPrintTypeOptions,
} from "./deprecated.ts";
export { parseGroupByOption } from "./group-by-directive.ts";
export { parseHomepageOption } from "./homepage.ts";

/**
 * Takes the output adapter from the raw sources: deepmerge strips the methods
 * off a class-based adapter. An `undefined` adapter counts as unset; `??` is
 * not used as it would also skip `null`, which a config file sets to disable
 * an adapter inherited from GraphQL Config.
 *
 * @internal
 */
const resolveOutputAdapter = (
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfig: unknown,
): ConfigOptions["outputAdapter"] => {
  return configFileOpts?.outputAdapter === undefined
    ? (graphqlConfig as Maybe<ConfigOptions>)?.outputAdapter
    : configFileOpts.outputAdapter;
};

/**
 * Builds the complete configuration object by merging options from multiple sources
 * in order of precedence:
 * 1. CLI options (highest priority)
 * 2. Configuration file options
 * 3. GraphQL Config options
 * 4. Default options (lowest priority)
 *
 * @param configFileOpts - Options from the configuration file
 * @param cliOpts - Options from the command line interface
 * @param id - The configuration ID used when referencing multiple schemas
 * @param context - Internal context set by GraphQL-Markdown entry points (telemetry trigger)
 * @returns A promise resolving to the final merged configuration object
 * @example
 * ```typescript
 * // Basic usage with minimal options
 * const config = await buildConfig(
 *   { baseURL: "api" }, // Config file options
 *   { pretty: true }    // CLI options
 * );
 *
 * // With specific config ID
 * const config = await buildConfig(
 *   { schema: "./schemas/users.graphql" },
 *   { force: true },
 *   "users"
 * );
 *
 * // The resulting config will contain all required options
 * // with values from CLI taking precedence over config file,
 * // and defaults filling in any missing values
 * ```
 * @see {@link Options} for the complete configuration interface
 * @see {@link DEFAULT_OPTIONS} for default values
 */

/**
 * Run flags of the telemetry report: what triggered the run, and whether the
 * report is skipped (runs that only print the configuration).
 *
 * @param context - Context given to `buildConfig`.
 * @returns The `trigger` and `skip` fields of the telemetry report.
 */
const getTelemetryRunFlags = (
  context?: BuildConfigContext,
): Pick<TelemetryReport, "skip" | "trigger"> => {
  return { trigger: context?.trigger, skip: context?.skipTelemetry };
};

export const buildConfig = async (
  configFileOpts: Maybe<ConfigOptions>,
  cliOpts?: Maybe<CliOptions>,
  id: Maybe<string> = "default",
  context?: BuildConfigContext,
): Promise<Options> => {
  cliOpts ??= {};

  const graphqlConfig = await loadConfiguration(id);

  // Precedence (lowest first): built-in defaults, entry-point defaults (for
  // example a framework package's formatter), GraphQL Config, config file.
  // An option set to `undefined` is ignored: it does not override a
  // lower-precedence value.
  const config = deepmerge({ all: true, onlyDefinedProperties: true })(
    DEFAULT_OPTIONS,
    context?.defaults ?? {},
    graphqlConfig ?? {},
    configFileOpts ?? {},
  ) as unknown as ConfigOptions;

  assertSupportedOptions(config);

  // deepmerge rebuilds objects as prototype-less plain copies, which strips the
  // methods off a class-based adapter. Take it from the raw sources instead, so
  // `new MyAdapter()` keeps working as well as an object literal.
  // Like the merge above, an `undefined` adapter counts as unset. `??` is not
  // used: it would also skip `null`, which a config file sets to disable an
  // adapter inherited from GraphQL Config.
  const outputAdapter = resolveOutputAdapter(configFileOpts, graphqlConfig);

  const { onlyDocDirective, skipDocDirective } = getVisibilityDirectives(
    cliOpts,
    config,
  );

  // Precedence of each option: CLI > config > default.
  const baseURL = resolveOption(
    cliOpts.base,
    config.baseURL,
    DEFAULT_OPTIONS.baseURL,
  )!;
  const force = resolveOption(
    cliOpts.force,
    config.force,
    DEFAULT_OPTIONS.force,
  )!;
  const linkRoot = resolveOption(
    cliOpts.link,
    config.linkRoot,
    DEFAULT_OPTIONS.linkRoot,
  )!;
  const prettify = resolveOption(
    cliOpts.pretty,
    config.pretty,
    DEFAULT_OPTIONS.pretty,
  )!;
  const rootPath = resolveOption(
    cliOpts.root,
    config.rootPath,
    DEFAULT_OPTIONS.rootPath,
  )!;
  const schemaLocation = resolveOption<Pointer>(
    cliOpts.schema,
    config.schema as Maybe<Pointer>,
    DEFAULT_OPTIONS.schema,
  )!;
  const customTmpDir = resolveOption(cliOpts.tmp, config.tmpDir);

  const outputDir = join(rootPath, baseURL);
  // The default depends on the output folder, so it is resolved once that is known.
  const isDefaultTmpDir = customTmpDir === undefined;
  const tmpDir = customTmpDir ?? getDefaultDiffDir(outputDir);

  const printTypeOptions = getPrintTypeOptions(
    cliOpts,
    config.printTypeOptions,
  );

  const graphqlConfigOpts = graphqlConfig as Maybe<ConfigOptions>;

  const formatter = cliOpts.formatter ?? config.formatter;
  validateFormatterSpecifier(
    formatter,
    cliOpts,
    configFileOpts,
    graphqlConfigOpts,
  );
  validateConfigLoaders(config.loaders, configFileOpts, graphqlConfigOpts);

  // Same trusted/untrusted distinction as diffMethod (there is no CLI flag for
  // changelog). Carried on the built options (`changelogTrusted`) so the
  // changelog page generation and `changelog update` can forward it as
  // `runtime.trusted`: an untrusted `changelog.file` must stay inside the
  // project directory, a trusted one (options passed to `buildConfig`) may
  // point anywhere.
  const changelogTrusted = !isUntrustedChangelog(
    config,
    configFileOpts,
    graphqlConfigOpts,
  );
  const changelog = await getChangelogOption(
    config.changelog,
    changelogTrusted,
  );

  const telemetryReport = {
    configFileOpts,
    extension: graphqlConfig as Maybe<ConfigOptions>,
    cliOpts,
    id,
    ...getTelemetryRunFlags(context),
  };
  // fire and forget: async, never throws nor rejects (see reportTelemetry)
  void reportTelemetry(telemetryReport);

  return {
    baseURL,
    // Omitted entirely when unset (not `undefined`): consumers fingerprint and
    // compare the built options, and an explicit undefined key would change
    // their shape.
    ...(changelog === undefined ? {} : { changelog, changelogTrusted }),
    decorators: getDecoratorsOption(config.decorators),
    diffMethod: resolveDiffMethodOption(
      force,
      cliOpts,
      config,
      configFileOpts,
      graphqlConfigOpts,
    ),
    docOptions: getDocOptions(cliOpts, config.docOptions),
    force,
    groupByDirective: resolveGroupByDirective(cliOpts, config),
    homepageLocation: parseHomepageOption(cliOpts.homepage, config.homepage),
    id: id ?? DEFAULT_OPTIONS.id,
    linkRoot,
    loaders: config.loaders,
    formatter,
    metatags: config.metatags ?? DEFAULT_OPTIONS.metatags,
    onlyDocDirective,
    outputAdapter,
    outputDir,
    prettify,
    printTypeOptions,
    schemaLocation,
    skipDocDirective,
    telemetryContext: resolveTelemetryContext(telemetryReport),
    tmpDir,
    isDefaultTmpDir,
  };
};
