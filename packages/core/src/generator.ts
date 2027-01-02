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
  CategoryFolder,
  ChangelogEntry,
  ChangeBadgeLookup,
  DiffMethodConfig,
  DiffModule,
  DirectiveName,
  EntityLinkResolver,
  Formatter,
  GeneratorOptions,
  GraphQLDirective,
  GraphQLSchema,
  LoaderOption,
  Maybe,
  MetaInfo,
  OutputAdapter,
  PackageName,
  SchemaChange,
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

import {
  fsOutputAdapter,
  maskPointer,
  runtimeModuleSpecifier,
  toString,
} from "@graphql-markdown/utils";

import { access, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
  getDiffMethod,
  validateLoadersSpecifiers,
  validateModuleSpecifierScheme,
} from "./config/index.ts";
import {
  checkSchemaChanges,
  hasChanges,
  refreshSchemaReference,
} from "./diff/index.ts";
import {
  hashHomepage,
  hasHomepageChanged,
  saveHomepageHash,
} from "./homepage-state.ts";
import { Printer } from "@graphql-markdown/printer-legacy";

import {
  CHANGELOG_PAGE_NAME,
  loadChangeBadges,
  loadChangelogEntries,
  type ChangelogReleaseInfo,
  writeChangelogPage,
} from "./changelog/index.ts";
import { createEntityLinkResolver } from "./changelog/links.ts";
import { getPrinter } from "./render/printer.ts";
import {
  getRenderer,
  logHandlerErrors,
  Renderer,
  type RendererOptions,
  writePageOutput,
} from "./render/renderer.ts";
import { getEvents } from "./events/emitter.ts";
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
import { registerFormatterHandlers } from "./events/handlers.ts";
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
 * Logged once when a diff hook writes `event.output` under `NONE`/`FORCE`:
 * those settings always regenerate, so the hook decision cannot veto them.
 */
const HOOK_DECISION_IGNORED_MESSAGE =
  'A diff hook decision (event.output) was ignored: "diffMethod" is NONE or FORCE, which always regenerates.';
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
 * Asynchronously loads an MDX module dynamically.
 *
 * @param formatter - The formatter package name or path to import. Can be null or undefined.
 *   A relative path is resolved from the current working directory.
 * @returns A promise that resolves to the imported module, or undefined if the
 *   formatter parameter is null or undefined.
 * @throws Error if the configured formatter module cannot be imported.
 *
 * @throws Error when the formatter specifier uses a URL scheme: no caller
 *   should make `import()` execute inline or remote code. Absolute paths
 *   remain allowed for programmatic use; the config parsing boundary
 *   (buildConfig) rejects them for configuration files.
 *
 * @internal
 */
export const loadMDXModule = async (
  formatter: Maybe<PackageName | string>,
): Promise<unknown> => {
  if (formatter === undefined || formatter === null) {
    return undefined;
  }
  // Defense in depth: buildConfig validates the specifier during config
  // parsing, but GeneratorOptions can be passed programmatically, bypassing
  // it.
  validateModuleSpecifierScheme(formatter, "formatter");
  // Specifier is only known at runtime (user-configured formatter package).
  // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
  // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(formatter);
  return import(specifier).catch((error: unknown) => {
    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot load formatter "${formatter}": ${errorMessage}`, {
      cause: error,
    });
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

// For log messages: the credentials of a schema URL are masked.
const formatSchemaLocation = (schemaLocation: SchemaLocation): string => {
  const locations = Array.isArray(schemaLocation)
    ? schemaLocation
    : [toString(schemaLocation)];
  return locations.map(maskPointer).join(", ");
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
 * @throws Error when a loader specifier uses a URL scheme. Absolute paths
 *   remain allowed for programmatic use; the config parsing boundary
 *   (buildConfig) rejects them for configuration files.
 *
 * @internal
 */
export const loadGraphqlSchema = async (
  schemaLocation: SchemaLocation,
  loadersList: Maybe<LoaderOption>,
): Promise<Maybe<GraphQLSchema>> => {
  // Defense in depth: buildConfig validates loader specifiers during config
  // parsing, but GeneratorOptions can be passed programmatically, bypassing
  // it. The import() sink itself is getDocumentLoaders, in
  // @graphql-markdown/graphql.
  validateLoadersSpecifiers(loadersList, validateModuleSpecifierScheme);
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
 * Outcome of the schema difference check.
 */
export interface SchemaDifferences {
  /** `true` when the documentation should be (re)generated. */
  changed: boolean;
  /**
   * The changes reported by the diff module's optional `getSchemaChanges`
   * export, when the module provides them.
   */
  changes?: SchemaChange[];
  /**
   * The loaded diff module, when a check ran against one. Used to detect
   * optional capabilities (e.g. `updateSchemaReference`).
   */
  diffModule?: DiffModule;
  /** The resolved diff configuration, when a check ran against a module. */
  diffConfig?: DiffMethodConfig;
}

/**
 * Checks if there are differences in the GraphQL schema compared to a previous version.
 *
 * @param schema - The GraphQL schema to check for differences.
 * @param schemaLocation - The location/path of the schema file, passed to the diff module.
 * @param diffMethod - The method to use for detecting differences: `NONE`/`FORCE` (or an absent value) skip the check and always regenerate, a {@link DiffMethodConfig} delegates to the configured diff module. A legacy string form is resolved like the configuration resolves it.
 * @param tmpDir - The temporary directory path used for storing and comparing schema versions.
 * @param isDefaultTmpDir - Whether `tmpDir` is the default folder, which the diff module then checks.
 *
 * @returns A promise that resolves to the check outcome: whether changes are
 *          detected, the reported changes when the module provides them, and
 *          the loaded module for capability detection.
 *
 * @remarks
 * When no changes are detected, a log message is generated indicating that the schema is unchanged.
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getSchemaDifferences = async (
  schema: GraphQLSchema,
  schemaLocation: SchemaLocation,
  diffMethod: Maybe<DiffMethodConfig | TypeDiffMethod>,
  tmpDir: string,
  isDefaultTmpDir: boolean = false,
): Promise<SchemaDifferences> => {
  if (diffMethod === undefined || diffMethod === null) {
    return { changed: true };
  }

  // A legacy string form can still be passed programmatically, bypassing
  // buildConfig: resolve it exactly like the configuration does.
  const resolved =
    typeof diffMethod === "string" ? getDiffMethod(diffMethod) : diffMethod;

  if (typeof resolved === "string") {
    // "NONE" or "FORCE": no diff module is involved, always regenerate.
    return { changed: true };
  }

  const check = await checkSchemaChanges(schema, tmpDir, resolved, {
    isDefaultTmpDir,
    schemaLocation,
  });
  return {
    changed: check.changed,
    changes: check.changes,
    diffModule: check.module,
    diffConfig: resolved,
  };
};

/**
 * Tells whether the documentation should be (re)generated.
 *
 * @param schema - The GraphQL schema to check for differences.
 * @param _schemaLocation - Unused, kept for the published signature.
 * @param diffMethod - The diff method name, or `NONE` to skip the check.
 * @param tmpDir - The folder where the schema reference is stored.
 * @param isDefaultTmpDir - Whether `tmpDir` is the default folder.
 * @returns `true` if the schema changed or cannot be compared.
 *
 * @deprecated Use {@link getSchemaDifferences}.
 */
export const checkSchemaDifferences = async (
  schema: GraphQLSchema,
  _schemaLocation: SchemaLocation,
  diffMethod: Maybe<TypeDiffMethod>,
  tmpDir: string,
  isDefaultTmpDir: boolean = false,
): Promise<boolean> => {
  if (diffMethod === "NONE") {
    return true;
  }
  return hasChanges(schema, tmpDir, diffMethod, undefined, { isDefaultTmpDir });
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
  mdxModule: unknown,
  start: bigint,
  outcome: GenerationOutcome,
): Promise<void> => {
  // Get events AFTER the formatter hooks registration, which can reset the
  // singleton
  const events = getEvents();

  // Emitted before destructuring `options` below, so a hook that mutates
  // `event.data.config` (same object reference as `options`) is picked up.
  await events.emitAsync(
    ConfigBuildEvents.AFTER_BUILD,
    new ConfigBuildEvent({ config: options }),
  );

  const {
    baseURL,
    changelog,
    changelogTrusted,
    decorators,
    diffMethod,
    docOptions,
    force,
    groupByDirective,
    homepageLocation,
    id,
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

  // MDX module-derived values, extracted up front (before the diff check) so
  // the changelog page can be generated even when the diff decision skips
  // type page generation.
  const mdxFormatter = getFormatterFromMDXModule(mdxModule, docOptions);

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

  // The resolved destination adapter, shared by the renderer and by the
  // changelog page write.
  const resolvedOutputAdapter = outputAdapter ?? fsOutputAdapter;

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

  // L1: pass the real outputDir (not tmpDir) to the BEFORE_CHECK event.
  // The event's mutable `output` is read-only here: a hook setting it on the
  // BEFORE_CHECK event has no effect (a fresh event carries the decision for
  // AFTER_CHECK). See DiffCheckEvent TSDoc.
  await events.emitAsync(
    DiffEvents.BEFORE_CHECK,
    new DiffCheckEvent({
      schema,
      outputDir,
    }),
  );
  const differences = await getSchemaDifferences(
    schema,
    location,
    diffMethod,
    tmpDir,
    isDefaultTmpDir,
  );
  const afterCheckEvent = new DiffCheckEvent(
    {
      schemaHasChanges: differences.changed,
      changes: differences.changes,
    },
    differences.changed,
  );
  // L3: a hook veto must be honored even when it writes the value the event
  // already holds — e.g. `event.output = false` on a decision that is
  // already false because the diff reported no changes. A value comparison
  // against the initial value cannot see that write, so track writes with an
  // instance accessor instead of comparing values.
  const initialOutput = afterCheckEvent.output;
  let hookOutput: boolean | undefined;
  Object.defineProperty(afterCheckEvent, "output", {
    configurable: true,
    enumerable: true,
    get: () => {
      return hookOutput ?? initialOutput;
    },
    set: (value: boolean) => {
      hookOutput = value;
    },
  });
  await events.emitAsync(DiffEvents.AFTER_CHECK, afterCheckEvent);
  // Hooks may override the mutable output decision (e.g. an afterCheckDiffHook
  // setting event.output = false skips generation); it replaces the raw check
  // result from here on.
  // `NONE`/`FORCE` involve no diff module (no `diffConfig`): they always
  // regenerate, so the hook decision is ignored there.
  const hookCanDecide = differences.diffConfig !== undefined;
  if (!hookCanDecide && hookOutput !== undefined) {
    log(HOOK_DECISION_IGNORED_MESSAGE);
  }
  const schemaHasChanges = hookCanDecide
    ? afterCheckEvent.output
    : differences.changed;
  // A hook wrote `output = false`: an authoritative veto (Decision 2A),
  // honored regardless of the diff result or the output directory state,
  // except under `NONE`/`FORCE`.
  const hookVetoed = hookCanDecide && hookOutput === false;

  // Loads the changelog entries once per run, before the printer is
  // initialized, so the page writer (and any later consumer) reuses them.
  let releaseInfo: ChangelogReleaseInfo | undefined;
  const readEntries = async (): Promise<ChangelogEntry[] | undefined> => {
    if (changelog === undefined || changelog === null) {
      return undefined;
    }
    return loadChangelogEntries({
      config: changelog,
      schema,
      schemaLocation: location,
      tmpDir,
      isDefaultTmpDir,
      // The project root: core resolves every relative path against the
      // process working directory, so that is the base the changelog package
      // must resolve `changelog.file` against too.
      cwd: process.cwd(),
      // Fail closed: without the flag from `buildConfig` (programmatic
      // options that bypass it), the changelog configuration is treated as
      // untrusted and `changelog.file` must stay inside the project.
      trusted: changelogTrusted ?? false,
      // The project instance id: the default snapshot directory is per instance.
      instanceId: id ?? undefined,
      onReleaseInfo: (info) => {
        releaseInfo = info;
      },
    });
  };

  let entries: ReturnType<typeof readEntries> | undefined;
  const loadEntries = async (): ReturnType<typeof readEntries> => {
    entries ??= readEntries();
    return entries;
  };

  // A navigation listing the changelog page is built by an AFTER_RENDER
  // listener, which needs every page: a skipped run cannot add it. So with
  // such a listener, the run that creates the page is not skipped.
  const isNewChangelogPage = async (): Promise<boolean> => {
    if (
      changelog === undefined ||
      changelog === null ||
      events.listenerCount(RenderFilesEvents.AFTER_RENDER) === 0
    ) {
      return false;
    }
    try {
      await access(join(outputDir, `${CHANGELOG_PAGE_NAME}${mdxExtension}`));
      return false;
    } catch {
      // No page to add when the entries cannot be loaded.
      return (await loadEntries()) !== undefined;
    }
  };

  // The changelog page writer, shared by the skip path and the generation
  // path so the page goes through the same write pipeline either way:
  // front matter, prettify, the transformRenderedPage hook, then the adapter
  // write (see writePageOutput, also used by Renderer.writeOutput).
  const writeChangelog = async (
    entries: ChangelogEntry[] | undefined,
    resolveLink?: EntityLinkResolver,
    badgesShown = false,
  ): Promise<boolean> => {
    if (entries === undefined) {
      return false;
    }
    const filePath = join(outputDir, `${CHANGELOG_PAGE_NAME}${mdxExtension}`);
    const transform =
      transformRenderedPage === undefined
        ? undefined
        : (text: string): string => {
            return transformRenderedPage(text, {
              filePath,
              outputDir,
              baseURL,
              linkRoot,
            });
          };
    return writeChangelogPage({
      entries,
      formatter: mdxFormatter,
      frontMatter: docOptions?.frontMatter,
      resolveLink,
      config: changelog ?? undefined,
      releaseInfo,
      badgesShown,
      writePage: async (content: string): Promise<void> => {
        await writePageOutput(
          resolvedOutputAdapter,
          filePath,
          content,
          prettify,
          transform,
        );
      },
    });
  };

  const [onlyDocDirectives, skipDocDirectives] = resolveSkipAndOnlyDirectives(
    onlyDocDirective,
    skipDocDirective,
    schema,
  );

  // Extract mdxDeclaration from the MDX module (if available)
  const mdxDeclaration = getMDXModuleProperty<string>(
    mdxModule,
    "mdxDeclaration",
  );

  // Initializes the printer for the given root types. Shared by the generation
  // path and by the changelog page on the skip path, which needs the printer's
  // link options but renders no type page.
  const initPrinter = async (
    groups: ReturnType<typeof getGroups>,
    changeBadges?: ChangeBadgeLookup,
  ): Promise<Awaited<ReturnType<typeof getPrinter>>> => {
    return getPrinter(
      // config mandatory
      {
        baseURL,
        linkRoot,
        schema,
      },

      // options
      {
        changeBadges,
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
  };

  const getRendererOptions = (
    printer: RendererOptions["printer"],
    groups: RendererOptions["group"],
  ): RendererOptions => {
    return {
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
    };
  };

  // The changelog links must name the same category folders as the pages do:
  // both get them from the renderer.
  const createLinkResolver = (
    renderer: InstanceType<typeof Renderer>,
  ): EntityLinkResolver | undefined => {
    const printerOptions = Printer.options;
    return createEntityLinkResolver(
      schema,
      printerOptions && {
        ...printerOptions,
        formatCategoryFolderName: (
          categoryName: string,
          folder?: CategoryFolder,
        ): string => {
          return renderer.resolvePrintedCategoryFolder(categoryName, folder);
        },
      },
    );
  };

  // Read before rendering: a save made meanwhile is seen by the next run. Only
  // a diff module can skip a run, so nothing is recorded without one.
  const homepageHash =
    differences.diffConfig === undefined
      ? undefined
      : await hashHomepage(homepageLocation);

  let skipTypePages = false;
  if (!schemaHasChanges) {
    const schemaName = formatSchemaLocation(location);
    // Decision 2A: a hook setting event.output = false is an authoritative
    // veto, respected even when the output directory is empty and even when
    // the diff itself reported no changes. Distinguish it from the diff check
    // reporting "no changes" with no hook write, which still regenerates when
    // no output exists yet.
    if (hookVetoed) {
      log(
        `Generation skipped for schema "${schemaName}" by a diff hook decision (event.output = false).`,
      );
      skipTypePages = true;
    } else if (!(await hasExistingOutput(outputDir, outputAdapter))) {
      log(
        `No changes detected in schema "${schemaName}", but "${outputDir}" has no documentation yet: generating it.`,
      );
    } else if (
      await hasHomepageChanged(homepageHash, {
        outputDir,
        tmpDir,
        isDefaultTmpDir,
      })
    ) {
      log(
        `No changes detected in schema "${schemaName}", but the homepage changed: generating the documentation.`,
      );
    } else if (await isNewChangelogPage()) {
      log(
        `No changes detected in schema "${schemaName}", but "${outputDir}" has no changelog page yet: generating the documentation.`,
      );
    } else {
      log(
        `No changes detected in schema "${schemaName}": documentation not regenerated. Use --force to regenerate.`,
      );
      skipTypePages = true;
    }
  }

  if (skipTypePages) {
    outcome.skipped = true;
    // Tech lead decision (adversarial review, Finding 5): the changelog page
    // is always generated, regardless of the diff skip decision — the
    // changelog has its own notion of change (git history). Only type page
    // generation is skipped: the homepage, the render-files event and the
    // schema reference refresh stay skipped, and `getRenderer` is never
    // called (its ensureDir could empty the output directory).
    //
    // Tech lead decision 2C: a hook veto can opt the changelog page into
    // the skip by setting event.data.skipChangelogOnVeto = true on the
    // AFTER_CHECK event. Default false: the changelog page is written even
    // when the hook vetoes. The flag only applies to a hook veto, not to a
    // plain "no changes" diff skip.
    if (hookVetoed && afterCheckEvent.data.skipChangelogOnVeto === true) {
      log(
        `Changelog page skipped for schema "${formatSchemaLocation(location)}": the diff hook vetoed generation with skipChangelogOnVeto set.`,
      );
      return;
    }
    const changelogEntries = await loadEntries();
    // The changelog links the types it names to their pages: initialize the
    // printer (static options only, nothing is written) so the links match
    // what a full generation produces.
    let resolveLink: EntityLinkResolver | undefined;
    if (changelogEntries !== undefined) {
      try {
        const rootTypes = getSchemaMap(schema);
        const groups = getGroups(rootTypes, groupByDirective);
        const printer = await initPrinter(groups);
        // Not `getRenderer`: that prepares the output directory, and can empty
        // it. This one only names the category folders.
        const renderer = new Renderer(getRendererOptions(printer, groups));
        renderer.preCollectCategories(Object.keys(rootTypes));
        resolveLink = createLinkResolver(renderer);
      } catch (error: unknown) {
        // Links are an optional enhancement of the changelog page: a printer
        // that cannot initialize must not fail a run that only skips pages.
        const detail = error instanceof Error ? error.message : String(error);
        log(
          `The changelog entities are not linked: the printer could not be initialized (${detail}).`,
          LogLevel.warn,
        );
      }
    }
    const skipBadges = await loadChangeBadges({
      config: changelog,
      entries: changelogEntries,
      schema,
      releaseInfo,
    });
    await writeChangelog(
      changelogEntries,
      resolveLink,
      skipBadges !== undefined,
    );
    return;
  }

  events.emit(SchemaEvents.BEFORE_MAP, new SchemaEvent({ schema }));
  const rootTypes = getSchemaMap(schema);
  events.emit(SchemaEvents.AFTER_MAP, new SchemaEvent({ schema, rootTypes }));

  const groups = getGroups(rootTypes, groupByDirective);

  const changelogEntries = await loadEntries();

  const changeBadges = await loadChangeBadges({
    config: changelog,
    entries: changelogEntries,
    schema,
    releaseInfo,
  });

  const printer = await initPrinter(groups, changeBadges);

  const renderer = await getRenderer(getRendererOptions(printer, groups));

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

  const homepageWritten = await renderer.renderHomepage(homepageLocation);

  const afterRenderHomepageEvent = new RenderHomepageEvent({
    outputDir,
  });
  await events.emitAsync(
    RenderHomepageEvents.AFTER_RENDER,
    afterRenderHomepageEvent,
  );

  // Changelog page, written at the output root after the homepage. Errors are
  // logged as warnings and never fail the generation. Written after the
  // renderer exists: its ensureDir (force-empty) must not wipe the page.
  // The printer is initialized by now, so its options give the exact page URL
  // of every type and directive.
  let resolveLink: EntityLinkResolver | undefined;
  if (changelog !== undefined && changelog !== null) {
    try {
      resolveLink = createLinkResolver(renderer);
    } catch (error: unknown) {
      // Links are an optional enhancement of the changelog page: a resolver
      // that cannot be created must not fail the whole generation.
      const detail = error instanceof Error ? error.message : String(error);
      log(`The changelog entities are not linked: ${detail}`, LogLevel.warn);
    }
  }
  const changelogWritten = await writeChangelog(
    changelogEntries,
    resolveLink,
    changeBadges !== undefined,
  );

  const { errors: renderFilesErrors } = await events.emitAsync(
    RenderFilesEvents.AFTER_RENDER,
    new RenderFilesEvent({
      baseURL,
      outputDir,
      rootDir: dirname(outputDir),
      pages,
      // lets a preset with a generated navigation list the page
      changelogPage: changelogWritten
        ? `${CHANGELOG_PAGE_NAME}${mdxExtension}`
        : undefined,
      // the resolved adapter, so a hook never has to fall back for itself
      outputAdapter: renderer.outputAdapter,
    }),
  );
  // without this a failure to write mdBook's SUMMARY.md is dropped, and the
  // success line below claims the documentation is complete
  logHandlerErrors(RenderFilesEvents.AFTER_RENDER, renderFilesErrors);
  outcome.postError = renderFilesErrors[0];

  // refreshed only once the output is complete: a failed run must not be
  // skipped next time because its schema was already recorded.
  // Capability check, not a method-name gate: any configured diff module
  // exporting `updateSchemaReference` gets its reference refreshed.
  if (
    renderFilesErrors.length === 0 &&
    differences.diffConfig !== undefined &&
    typeof differences.diffModule?.updateSchemaReference === "function"
  ) {
    await refreshSchemaReference(schema, tmpDir, differences.diffConfig, {
      isDefaultTmpDir,
      schemaLocation: location,
      // the check above already warned about an unusable folder
      quiet: true,
    });
  }

  if (homepageWritten && renderFilesErrors.length === 0) {
    await saveHomepageHash(homepageHash, {
      outputDir,
      tmpDir,
      isDefaultTmpDir,
    });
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
 * Runs a generation with the hooks of its formatter registered, and removes
 * them when the run ends, however it ends.
 */
const runWithFormatter = async (
  options: GeneratorOptions,
  start: bigint,
  outcome: GenerationOutcome,
): Promise<void> => {
  await Logger(options.loggerModule);

  const mdxModule = await loadMDXModule(options.formatter);
  const detachHooks = registerFormatterHandlers(mdxModule);
  try {
    await runGeneration(options, mdxModule, start, outcome);
  } finally {
    detachHooks();
  }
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
    await runWithFormatter(options, start, outcome);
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
