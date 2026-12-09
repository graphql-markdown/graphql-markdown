/**
 * Core generator functionality for GraphQL Markdown documentation.
 *
 * This module contains the main functionality for generating markdown documentation
 * from GraphQL schemas. It handles schema loading, processing, and markdown generation
 * through appropriate printers and renderers.
 *
 * @packageDocumentation
 */
import type {
  DiffMethodName,
  DirectiveName,
  Formatter,
  GeneratorOptions,
  GraphQLDirective,
  GraphQLSchema,
  LoaderOption,
  Maybe,
  MetaInfo,
  OutputAdapter,
  PackageName,
  SchemaEntity,
  TransformRenderedPageHook,
  TypeDiffMethod,
  TypeHierarchyObjectType,
} from "@graphql-markdown/types";

import Logger, { log, LogLevel } from "@graphql-markdown/logger";

import {
  getDocumentLoaders,
  getGroups,
  getSchemaMap,
  loadSchema,
} from "@graphql-markdown/graphql";

import { runtimeModuleSpecifier, toString } from "@graphql-markdown/utils";

import { readdir } from "node:fs/promises";
import { dirname } from "node:path";

import { DiffMethod } from "./config.ts";
import { hasChanges, updateSchemaReference } from "./diff.ts";
import { getPrinter } from "./printer.ts";
import { getRenderer, logHandlerErrors } from "./renderer.ts";
import { getEvents } from "./event-emitter.ts";
import {
  ConfigBuildEvent,
  ConfigBuildEvents,
  SchemaEvent,
  SchemaEvents,
  DiffCheckEvent,
  DiffEvents,
  RenderRootTypesEvent,
  RenderRootTypesEvents,
  RenderHomepageEvent,
  RenderHomepageEvents,
  RenderFilesEvent,
  RenderFilesEvents,
} from "./events/index.ts";
import { registerMDXEventHandlers } from "./event-handlers.ts";
import { reportGeneration } from "./telemetry.ts";

/**
 * Supported file extensions for generated documentation files.
 *
 * @remarks
 * - MDX: MDX file extension (.mdx) for React component-enabled markdown
 * - MD: Standard markdown file extension (.md)
 */
const FILE_EXTENSION = {
  MDX: ".mdx",
  MD: ".md",
} as const;

/**
 * Constant representing nanoseconds per second.
 *
 * This constant is used for high-precision time measurements and conversions
 * between seconds and nanoseconds.
 *
 */
const NS_PER_SEC = 1e9;
/**
 * The number of decimal places to display when reporting times in seconds.
 *
 */
const SEC_DECIMALS = 3;
/**
 * Nanoseconds per millisecond, to convert `hrtime.bigint()` deltas to milliseconds.
 */
const NS_PER_MS = 1e6;

/**
 * Deprecation notice appended to the warning logged when the configured formatter cannot be loaded.
 */
const FORMATTER_LOAD_FALLBACK_DEPRECATION =
  "Falling back to the default formatter is deprecated: a formatter that cannot be loaded will stop generation in a future version.";

/**
 * Asynchronously loads an MDX module dynamically.
 *
 * @param formatter - The formatter package name or path to import. Can be null or undefined.
 *   A relative path is resolved from the current working directory.
 * @returns A promise that resolves to the imported module, or undefined if the
 *   formatter parameter is null or undefined, or if the module cannot be imported
 *   (a deprecation warning is logged and the default formatter is used).
 *
 * @internal
 */
export const loadMDXModule = async (
  formatter: Maybe<PackageName | string>,
): Promise<unknown> => {
  if (formatter === undefined || formatter === null) {
    return undefined;
  }
  // Specifier is only known at runtime (user-configured formatter package).
  // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
  // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(formatter);
  return import(specifier).catch((error: unknown) => {
    const errorMessage = error instanceof Error ? error.message : String(error);
    log(
      `Cannot load formatter "${formatter}": ${errorMessage}. ${FORMATTER_LOAD_FALLBACK_DEPRECATION}`,
      LogLevel.warn,
    );
    return undefined;
  });
};

/**
 * List of formatter function names that can be exported individually from an MDX module.
 */
const FORMATTER_FUNCTION_NAMES = [
  "formatMDXBadge",
  "formatMDXAdmonition",
  "formatMDXBullet",
  "formatMDXDetails",
  "formatMDXFrontmatter",
  "formatMDXLink",
  "formatMDXNameEntity",
  "formatMDXPermalink",
  "formatMDXSpecifiedByLink",
  "formatMDXTitle",
] as const;

/**
 * Gets a property from an MDX module, checking both the module directly and `module.default`.
 *
 * This handles the differences between ESM and CommonJS module exports when dynamically importing.
 *
 * @param mdxModule - The loaded MDX module
 * @param propertyName - The name of the property to extract
 * @returns The property value if found, otherwise undefined
 *
 * @internal
 */
export const getMDXModuleProperty = <T>(
  mdxModule: unknown,
  propertyName: string,
): T | undefined => {
  if (!mdxModule || typeof mdxModule !== "object") {
    return undefined;
  }

  const module = mdxModule as Record<string, unknown>;

  // Check for property directly on the module
  if (propertyName in module) {
    return module[propertyName] as T;
  }

  // Check for property on module.default (ESM default export)
  const defaultExport = module.default as Record<string, unknown> | undefined;
  if (defaultExport && propertyName in defaultExport) {
    return defaultExport[propertyName] as T;
  }

  return undefined;
};

/**
 * Extracts a formatter from an MDX module.
 *
 * Checks for formatter functions in the following order:
 * 1. A `createMDXFormatter` factory function (for internal/advanced usage)
 * 2. Individual exported formatter functions (e.g., `formatMDXBadge`, `formatMDXAdmonition`)
 *
 * @param mdxModule - The loaded MDX module that may contain formatter exports
 * @param meta - Optional metadata to pass to the formatter factory
 * @returns A partial Formatter with the found functions, or undefined if none found
 *
 * @internal
 */
export const getFormatterFromMDXModule = (
  mdxModule: unknown,
  meta?: MetaInfo,
): Partial<Formatter> | undefined => {
  if (!mdxModule || typeof mdxModule !== "object") {
    return undefined;
  }

  const module = mdxModule as Record<string, unknown>;
  const defaultExport = module.default as Record<string, unknown> | undefined;

  // Collect individual formatter functions (module takes precedence over module.default)
  const ownFunctions: Partial<Formatter> = {};
  let hasFormatter = false;

  for (const funcName of FORMATTER_FUNCTION_NAMES) {
    if (funcName in module && typeof module[funcName] === "function") {
      (ownFunctions as Record<string, unknown>)[funcName] = module[funcName];
      hasFormatter = true;
    } else if (
      defaultExport &&
      funcName in defaultExport &&
      typeof defaultExport[funcName] === "function"
    ) {
      (ownFunctions as Record<string, unknown>)[funcName] =
        defaultExport[funcName];
      hasFormatter = true;
    }
  }

  // Check for createMDXFormatter on the module, then on module.default (ESM)
  const factory = [module, defaultExport].find((source) => {
    return (
      source &&
      "createMDXFormatter" in source &&
      typeof source.createMDXFormatter === "function"
    );
  })?.createMDXFormatter as ((meta?: MetaInfo) => Formatter) | undefined;

  if (factory) {
    // Own exported functions override the ones built by the factory, so that
    // `{ ...preset, formatMDXBadge }` works despite spreading `createMDXFormatter`.
    return hasFormatter ? { ...factory(meta), ...ownFunctions } : factory(meta);
  }

  return hasFormatter ? ownFunctions : undefined;
};

/** Schema location once the configuration is loaded: one source or a list. */
type SchemaLocation = string[] | string;

const formatSchemaLocation = (schemaLocation: SchemaLocation): string => {
  return Array.isArray(schemaLocation)
    ? schemaLocation.join(", ")
    : toString(schemaLocation);
};

/**
 * Loads a GraphQL schema from the specified location using configured document loaders.
 *
 * @param schemaLocation - The location/path of the GraphQL schema to load (e.g., file path, URL, or glob pattern).
 * @param loadersList - Optional loader configuration for customizing how the schema is loaded.
 *
 * @returns A promise that resolves to the loaded GraphQL schema, or undefined when
 *   the loaders cannot be initialized. Errors raised while loading the schema are
 *   not caught: they reject the promise.
 *
 * @internal
 */
export const loadGraphqlSchema = async (
  schemaLocation: SchemaLocation,
  loadersList: Maybe<LoaderOption>,
): Promise<Maybe<GraphQLSchema>> => {
  const loaders = await getDocumentLoaders(loadersList);

  if (!loaders) {
    log(
      `An error occurred while loading GraphQL loader.\nCheck your dependencies and configuration.`,
      "error",
    );
    return undefined;
  }

  return loadSchema(schemaLocation, loaders);
};

/**
 * Checks if there are differences in the GraphQL schema compared to a previous version.
 *
 * @param schema - The GraphQL schema to check for differences.
 * @param schemaLocation - The location/path of the schema file for logging purposes.
 * @param diffMethod - The method to use for detecting differences. If set to `NONE`, changes detection is skipped.
 * @param tmpDir - The temporary directory path used for storing and comparing schema versions.
 * @param isDefaultTmpDir - Whether `tmpDir` is the default folder, which the diff module then checks.
 *
 * @returns A promise that resolves to `true` if changes are detected or if diff method is `NONE`,
 *          or `false` if no changes are detected.
 *
 * @remarks
 * When no changes are detected, a log message is generated indicating that the schema is unchanged.
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const checkSchemaDifferences = async (
  schema: GraphQLSchema,
  schemaLocation: SchemaLocation,
  diffMethod: Maybe<TypeDiffMethod>,
  tmpDir: string,
  isDefaultTmpDir: boolean = false,
): Promise<boolean> => {
  let changed = true;

  if (diffMethod !== DiffMethod.NONE) {
    changed = await hasChanges(
      schema,
      tmpDir,
      diffMethod as DiffMethodName,
      undefined,
      { isDefaultTmpDir },
    );
  }

  return changed;
};

/**
 * Resolves and retrieves GraphQL directive objects from the schema based on their names.
 *
 * Takes two lists of directive names (for "only" and "skip" documentation directives),
 * looks them up in the provided GraphQL schema, and returns the resolved directive objects.
 *
 * @param onlyDocDirective - A directive name or array of directive names for "only" documentation filtering
 * @param skipDocDirective - A directive name or array of directive names for "skip" documentation filtering
 * @param schema - The GraphQL schema to resolve directives from
 *
 * @returns A tuple containing two arrays: the first with resolved "only" directives,
 *          the second with resolved "skip" directives. Only defined directives are included.
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const resolveSkipAndOnlyDirectives = (
  onlyDocDirective: Maybe<DirectiveName | DirectiveName[]>,
  skipDocDirective: Maybe<DirectiveName | DirectiveName[]>,
  schema: GraphQLSchema,
): GraphQLDirective[][] => {
  return [onlyDocDirective, skipDocDirective].map(
    (directive: Maybe<DirectiveName | DirectiveName[]>) => {
      // Normalize to array and filter out null/undefined
      let directiveList: DirectiveName[];
      if (Array.isArray(directive)) {
        directiveList = directive;
      } else if (directive) {
        directiveList = [directive];
      } else {
        directiveList = [];
      }

      return directiveList
        .map((name: string) => {
          return schema.getDirective(name);
        })
        .filter((directive): directive is GraphQLDirective => {
          return directive !== undefined;
        });
    },
  );
};

/**
 * Tells whether the output folder already holds at least one file, in which case
 * an unchanged schema can skip generation. Only the default file system output is
 * checked: a custom `outputAdapter` has no way to tell, so it is never skipped.
 */
const hasExistingOutput = async (
  outputDir: string,
  outputAdapter: Maybe<OutputAdapter>,
): Promise<boolean> => {
  if (outputAdapter) {
    return false;
  }
  try {
    const entries = await readdir(outputDir, {
      recursive: true,
      withFileTypes: true,
    });
    return entries.some((entry) => {
      return entry.isFile();
    });
  } catch {
    return false;
  }
};

/** Facts about a generation run, collected for telemetry and returned to the caller. */
export interface GenerationOutcome {
  /** Number of pages generated. */
  pages: number;
  /** `true` when the schema could not be loaded. */
  noSchema: boolean;
  /** First post-processing error reported by a render hook, if any. */
  postError?: unknown;
  /** `true` when generation was skipped because the schema is unchanged and the output already exists. */
  skipped: boolean;
}

// fallow-ignore-next-line complexity
const runGeneration = async (
  options: GeneratorOptions,
  start: bigint,
  outcome: GenerationOutcome,
): Promise<void> => {
  await Logger(options.loggerModule);

  const mdxModule = await loadMDXModule(options.formatter);
  // Register MDX lifecycle event handlers if mdxModule loaded successfully
  // This must be called BEFORE getEvents() because it resets the singleton
  registerMDXEventHandlers(mdxModule);

  // Get events AFTER registration (registerMDXEventHandlers resets and recreates the singleton)
  const events = getEvents();

  // Emitted before destructuring `options` below, so a hook that mutates
  // `event.data.config` (same object reference as `options`) is picked up.
  await events.emitAsync(
    ConfigBuildEvents.AFTER_BUILD,
    new ConfigBuildEvent({ config: options }),
  );

  const {
    baseURL,
    decorators,
    diffMethod,
    docOptions,
    force,
    groupByDirective,
    homepageLocation,
    linkRoot,
    loaders: loadersList,
    metatags,
    onlyDocDirective,
    outputAdapter,
    outputDir,
    prettify,
    printTypeOptions,
    schemaLocation,
    isDefaultTmpDir,
    skipDocDirective,
    tmpDir,
  } = options;

  // The configuration loader keeps a string or a list of strings.
  const location = schemaLocation as SchemaLocation;

  await events.emitAsync(
    SchemaEvents.BEFORE_LOAD,
    new SchemaEvent({
      schemaLocation: location,
    }),
  );
  const schema =
    options.preloadedSchema ?? (await loadGraphqlSchema(location, loadersList));
  await events.emitAsync(
    SchemaEvents.AFTER_LOAD,
    new SchemaEvent({
      schemaLocation: location,
      schema,
    }),
  );
  if (!schema) {
    log(
      `Failed to load GraphQL schema from location "${formatSchemaLocation(location)}".`,
      "error",
    );
    outcome.noSchema = true;
    return;
  }

  await events.emitAsync(
    DiffEvents.BEFORE_CHECK,
    new DiffCheckEvent({
      schema,
      outputDir: tmpDir,
    }),
  );
  const schemaHasChanges = await checkSchemaDifferences(
    schema,
    location,
    diffMethod,
    tmpDir,
    isDefaultTmpDir,
  );
  await events.emitAsync(
    DiffEvents.AFTER_CHECK,
    new DiffCheckEvent({ schemaHasChanges }),
  );

  if (!schemaHasChanges) {
    const schemaName = formatSchemaLocation(location);
    if (await hasExistingOutput(outputDir, outputAdapter)) {
      log(
        `No changes detected in schema "${schemaName}": documentation not regenerated. Use --force to regenerate.`,
      );
      outcome.skipped = true;
      return;
    }
    log(
      `No changes detected in schema "${schemaName}", but "${outputDir}" has no documentation yet: generating it.`,
    );
  }

  const [onlyDocDirectives, skipDocDirectives] = resolveSkipAndOnlyDirectives(
    onlyDocDirective,
    skipDocDirective,
    schema,
  );

  events.emit(SchemaEvents.BEFORE_MAP, new SchemaEvent({ schema }));
  const rootTypes = getSchemaMap(schema);
  events.emit(SchemaEvents.AFTER_MAP, new SchemaEvent({ schema, rootTypes }));

  const groups = getGroups(rootTypes, groupByDirective);

  // Extract formatter from the MDX module (for direct function calls)
  const mdxFormatter = getFormatterFromMDXModule(mdxModule, docOptions);

  // Extract mdxDeclaration from the MDX module (if available)
  const mdxDeclaration = getMDXModuleProperty<string>(
    mdxModule,
    "mdxDeclaration",
  );

  const printer = await getPrinter(
    // config mandatory
    {
      baseURL,
      linkRoot,
      schema,
    },

    // options
    {
      decorators,
      groups,
      meta: {
        generatorFrameworkName: docOptions?.generatorFrameworkName,
        generatorFrameworkVersion: docOptions?.generatorFrameworkVersion,
      },
      metatags,
      onlyDocDirectives,
      printTypeOptions,
      skipDocDirectives,
      sectionHeaderId: docOptions?.sectionHeaderId,
    },
    mdxFormatter,
    mdxDeclaration,
    // Pass event emitter to enable print events
    events,
  );

  // allow mdxModule to specify custom extension
  const mdxExtensionFromModule = getMDXModuleProperty<string>(
    mdxModule,
    "mdxExtension",
  );
  let mdxExtension: string;
  if (mdxExtensionFromModule) {
    mdxExtension = mdxExtensionFromModule;
  } else if (mdxModule) {
    mdxExtension = FILE_EXTENSION.MDX;
  } else {
    mdxExtension = FILE_EXTENSION.MD;
  }

  const transformRenderedPage = getMDXModuleProperty<TransformRenderedPageHook>(
    mdxModule,
    "transformRenderedPage",
  );

  const renderer = await getRenderer({
    printer,
    outputDir,
    baseURL,
    linkRoot,
    group: groups,
    prettify,
    docOptions: {
      ...docOptions,
      deprecated: printTypeOptions?.deprecated,
      force,
      hierarchy: printTypeOptions?.hierarchy as TypeHierarchyObjectType,
    },
    mdxExtension,
    outputAdapter,
    ...(transformRenderedPage !== undefined && { transformRenderedPage }),
  });

  // Pre-collect all categories before rendering to ensure consistent positions
  renderer.preCollectCategories(Object.keys(rootTypes));
  renderer.preCollectGeneratedDocPaths(rootTypes);

  const beforeRenderRootTypesEvent = new RenderRootTypesEvent({
    rootTypes,
  });
  await events.emitAsync(
    RenderRootTypesEvents.BEFORE_RENDER,
    beforeRenderRootTypesEvent,
  );

  const pages = await Promise.all(
    Object.keys(rootTypes).map(async (name) => {
      const typeName = name as SchemaEntity;
      return renderer.renderRootTypes(typeName, rootTypes[typeName]);
    }),
  );

  // Pages skipped by a hook or with no content are undefined: not counted.
  outcome.pages = pages.flat().filter(Boolean).length;

  const afterRenderRootTypesEvent = new RenderRootTypesEvent({
    rootTypes,
  });
  await events.emitAsync(
    RenderRootTypesEvents.AFTER_RENDER,
    afterRenderRootTypesEvent,
  );

  const beforeRenderHomepageEvent = new RenderHomepageEvent({
    outputDir,
  });
  await events.emitAsync(
    RenderHomepageEvents.BEFORE_RENDER,
    beforeRenderHomepageEvent,
  );

  await renderer.renderHomepage(homepageLocation);

  const afterRenderHomepageEvent = new RenderHomepageEvent({
    outputDir,
  });
  await events.emitAsync(
    RenderHomepageEvents.AFTER_RENDER,
    afterRenderHomepageEvent,
  );

  const { errors: renderFilesErrors } = await events.emitAsync(
    RenderFilesEvents.AFTER_RENDER,
    new RenderFilesEvent({
      baseURL,
      outputDir,
      rootDir: dirname(outputDir),
      pages,
      // the resolved adapter, so a hook never has to fall back for itself
      outputAdapter: renderer.outputAdapter,
    }),
  );
  // without this a failure to write mdBook's SUMMARY.md is dropped, and the
  // success line below claims the documentation is complete
  logHandlerErrors(RenderFilesEvents.AFTER_RENDER, renderFilesErrors);
  outcome.postError = renderFilesErrors[0];

  // refreshed only once the output is complete: a failed run must not be
  // skipped next time because its schema was already recorded
  if (
    renderFilesErrors.length === 0 &&
    (diffMethod === "SCHEMA-DIFF" || diffMethod === "SCHEMA-HASH")
  ) {
    await updateSchemaReference(
      schema,
      tmpDir,
      diffMethod as DiffMethodName,
      undefined,
      // the check above already warned about an unusable folder
      { isDefaultTmpDir, quiet: true },
    );
  }

  const duration = (
    Number(process.hrtime.bigint() - start) / NS_PER_SEC
  ).toFixed(SEC_DECIMALS);

  // a formatter that could not finish its output must not be reported as a
  // success: mdBook cannot build without the SUMMARY.md written by that hook
  if (renderFilesErrors.length > 0) {
    log(
      `Documentation generated in "${outputDir}" with base URL "${baseURL}", but ${renderFilesErrors.length} post-processing error(s) occurred: the output is incomplete.`,
      LogLevel.error,
    );
  } else {
    log(
      `Documentation successfully generated in "${outputDir}" with base URL "${baseURL}".`,
      "success",
    );
  }
  log(
    `${outcome.pages} pages generated in ${duration}s from schema "${formatSchemaLocation(schemaLocation as SchemaLocation)}".`,
  );
};

/**
 * Main entry point for generating Markdown documentation from a GraphQL schema.
 *
 * This function coordinates the entire documentation generation process:
 * - Loads and validates the schema
 * - Checks for schema changes if diffing is enabled
 * - Processes directives and groups
 * - Initializes printers and renderers
 * - Generates markdown files
 *
 * @param options - Complete configuration for the documentation generation
 * @returns Promise that resolves with the outcome of the run once documentation is fully generated
 */
export const generateDocFromSchema = async (
  options: GeneratorOptions,
): Promise<GenerationOutcome> => {
  const start = process.hrtime.bigint();
  const outcome: GenerationOutcome = {
    pages: 0,
    noSchema: false,
    skipped: false,
  };
  let failed = false;
  let thrown: unknown;

  try {
    await runGeneration(options, start, outcome);
  } catch (error) {
    failed = true;
    thrown = error;
    throw error;
  } finally {
    void reportGeneration({
      telemetry: options.telemetryContext,
      pages: outcome.pages,
      durationMs: Number(process.hrtime.bigint() - start) / NS_PER_MS,
      error: failed ? (thrown ?? new Error("unknown")) : undefined,
      noSchema: outcome.noSchema,
      postError: outcome.postError,
    });
  }

  return outcome;
};
