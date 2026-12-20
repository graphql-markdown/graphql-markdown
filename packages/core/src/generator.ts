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
  ChangelogConfig,
  DiffMethodConfig,
  DiffModule,
  DirectiveName,
  Formatter,
  FrontMatterOptions,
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
  formatFrontMatterObject,
  fsOutputAdapter,
  MARKDOWN_EOP,
  runtimeModuleSpecifier,
  toString,
} from "@graphql-markdown/utils";

import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
  getDiffMethod,
  validateLoadersSpecifiers,
  validateModuleSpecifierScheme,
} from "./config.ts";
import {
  hasChanges,
  DiffModuleLoadError,
  updateSchemaReference,
} from "./diff.ts";
import { getPrinter } from "./printer.ts";
import { getRenderer, logHandlerErrors, writePageOutput } from "./renderer.ts";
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
 * The diff module contract as consumed by the changelog package: only
 * `compareSchemas`, which the changelog reads to compare schema revisions
 * (falling back to the plain `@graphql-markdown/diff` comparison when the
 * module is absent or has none). Unlike the generation skip decision, the
 * changelog never calls `checkSchemaChanges`, so a module exporting only
 * `compareSchemas` is valid for the changelog.
 */
type ChangelogDiffModule = Pick<DiffModule, "compareSchemas">;

/**
 * The optional `@graphql-markdown/changelog` package, loaded dynamically.
 * Only the exports core consumes are typed here; the package is an optional
 * peer dependency, so it is imported at runtime only when `changelog` is set.
 */
interface ChangelogModule {
  generateChangelog: (
    config: ChangelogConfig,
    schema: GraphQLSchema,
    schemaPaths: string[],
    tmpDir: string,
    diffModule?: ChangelogDiffModule | null,
    runtime?: {
      cwd?: string;
      maxEntries?: number;
      isDefaultTmpDir?: boolean;
      trusted?: boolean;
    },
  ) => Promise<ChangelogEntryLike[]>;
  renderChangelog: (
    entries: ChangelogEntryLike[],
    formatter?: Formatter,
  ) => string;
}

/** Structural view of a changelog entry, as returned by `generateChangelog`. */
interface ChangelogEntryLike {
  ref: string;
  date: string;
  label?: string;
  changes: SchemaChange[];
}

/** Package name of the optional changelog package. */
const CHANGELOG_MODULE = "@graphql-markdown/changelog";

/** Output file name of the generated changelog page (without extension). */
const CHANGELOG_PAGE_NAME = "changelog";

/** Front matter title and sidebar label of the generated changelog page. */
const CHANGELOG_PAGE_TITLE = "Changelog";

/** A level-1 heading line inside the formatter's front matter block. */
const TITLE_HEADING = /^# /m;

/** The first heading of the rendered changelog page, and the blank lines after it. */
const LEADING_HEADING = /^# [^\n]*\n+/;

/**
 * Asynchronously loads the optional `@graphql-markdown/changelog` module.
 *
 * @returns A promise that resolves to the imported module, or undefined when
 *   the package is not installed (logs a warning and returns undefined).
 *
 * @internal
 */
export const loadChangelogModule = async (): Promise<
  ChangelogModule | undefined
> => {
  // Specifier is a constant, but resolved into a variable first: tsgo's CJS
  // emit of `import(fn(x))` with rewriteRelativeImportExtensions leaves `fn`
  // unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(CHANGELOG_MODULE);
  return import(specifier).catch((error: unknown) => {
    const errorMessage = error instanceof Error ? error.message : String(error);
    log(
      `An error occurred while loading the changelog package "${CHANGELOG_MODULE}": ${errorMessage}. Install it to enable the changelog feature.`,
      LogLevel.warn,
    );
    return undefined;
  }) as Promise<ChangelogModule | undefined>;
};

/**
 * Loads the diff module configured for the changelog (`changelog.diff`).
 *
 * This is a deliberately lighter loader than the `loadDiffModule` of
 * `./diff.ts`: the changelog only consumes the module's `compareSchemas`
 * export to compare schema revisions, so that is the only export required
 * here. The generation skip decision needs `checkSchemaChanges`, but the
 * changelog has its own notion of change (git history) and never calls it —
 * a module exporting only `compareSchemas` is valid for the changelog and
 * must not be rejected.
 *
 * @param config - The diff method configuration naming the module to load.
 * @returns The loaded module, typed against the {@link ChangelogDiffModule} contract.
 * @throws Error when the module cannot be loaded or does not export `compareSchemas`.
 *
 * @internal
 */
export const loadChangelogDiffModule = async (
  config: DiffMethodConfig,
): Promise<ChangelogDiffModule> => {
  // Defense in depth: buildConfig validates the specifier during config
  // parsing, but GeneratorOptions can be passed programmatically, bypassing
  // it. A URL scheme would make import() execute inline or remote code;
  // absolute paths stay allowed for programmatic use.
  validateModuleSpecifierScheme(config.module, "changelog.diff.module");

  // Specifier is only known at runtime (user-configured diff module).
  // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
  // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(config.module);

  let mod: ChangelogDiffModule;
  try {
    mod = (await import(specifier)) as ChangelogDiffModule;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new DiffModuleLoadError(config.module, message, { cause: error });
  }

  if (typeof mod.compareSchemas !== "function") {
    throw new TypeError(
      `Module '${config.module}' does not export a 'compareSchemas' function: it is not a valid changelog diff module.`,
    );
  }

  return mod;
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
 * @param schemaLocation - The location/path of the schema file for logging purposes.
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
export const checkSchemaDifferences = async (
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

  const check = await hasChanges(schema, tmpDir, resolved, {
    isDefaultTmpDir,
  });
  return {
    changed: check.changed,
    changes: check.changes,
    diffModule: check.module,
    diffConfig: resolved,
  };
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
 * Reduces a glob schema pointer to its static directory prefix, since the
 * git source matches literal repository paths (file or directory).
 * Non-glob locations are returned unchanged.
 *
 * @param location - A schema location, possibly a glob pattern
 * @returns The location up to (excluding) the first glob segment
 */
const globToStaticPrefix = (location: string): string => {
  if (!/[*?[\]{}]/.test(location)) {
    return location;
  }
  const segments = location.split("/");
  const firstGlob = segments.findIndex((segment) => {
    return /[*?[\]{}]/.test(segment);
  });
  const prefix = segments.slice(0, firstGlob).join("/");
  log(
    `The changelog "git" source cannot match the glob "${location}": it uses the directory "${prefix || "."}" instead.`,
    LogLevel.warn,
  );
  return prefix === "" ? "." : prefix;
};

/**
 * Normalizes a schema location to a list of file path strings, for the
 * changelog's git source. Non-string entries (e.g. pointer objects) are
 * dropped, and URL locations are filtered out with a warning: the git source
 * only supports SDL files committed to the repository, and a single URL
 * mixed into the locations must not kill the whole changelog.
 *
 * @param schemaLocation - The schema location as configured
 * @returns The schema file paths as a string array
 *
 * @internal
 */
const schemaLocationToPaths = (schemaLocation: SchemaLocation): string[] => {
  const locations = Array.isArray(schemaLocation)
    ? schemaLocation
    : [schemaLocation];
  const paths: string[] = [];
  for (const entry of locations) {
    if (typeof entry !== "string") {
      continue;
    }
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(entry)) {
      // Log only the URL origin: remote schema URLs may embed credentials
      // (userinfo or query parameters) that must not end up in logs.
      let display = "<url>";
      try {
        display = new URL(entry).origin;
      } catch {
        // Unparseable URL: keep the placeholder.
      }
      log(
        `The changelog "git" source skips the URL schema location "${display}": only schema files committed to the repository are supported. Use "source: snapshot" for remote schemas.`,
        LogLevel.warn,
      );
      continue;
    }
    paths.push(globToStaticPrefix(entry));
  }
  return paths;
};

/**
 * Options for {@link generateChangelogPage}.
 */
interface GenerateChangelogPageOptions {
  /** The resolved changelog configuration */
  config: ChangelogConfig;
  /** The loaded GraphQL schema */
  schema: GraphQLSchema;
  /** The schema location (for the git source paths) */
  schemaLocation: SchemaLocation;
  /** The temporary directory for the changelog cache */
  tmpDir: string;
  /** Whether `tmpDir` is the default cache folder, so the changelog package validates it before reading or writing its cache */
  isDefaultTmpDir: boolean;
  /**
   * The project root directory, against which the changelog package resolves
   * `changelog.file` and checks that an untrusted configuration stays inside
   * the project. Core resolves every relative path (schema location, output
   * directory, tmp directory) against the process working directory, so that
   * is the project root passed here.
   */
  cwd: string;
  /**
   * Whether the `changelog` configuration comes from a trusted source (a JS
   * config file or CLI flags) rather than an untrusted data config file
   * (`.graphqlrc.yml`), as computed by `buildConfig` (`changelogTrusted`).
   * Forwarded to the changelog package as `runtime.trusted`: untrusted
   * configurations must keep `changelog.file` inside the project directory.
   * Defaults to `false` (strict) when unknown — fail closed.
   */
  trusted: boolean;
  /** The active formatter, when any */
  formatter: Partial<Formatter> | undefined;
  /** The configured front matter option (`false` disables front matter) */
  frontMatter: Maybe<FrontMatterOptions>;
  /**
   * Writes the final page content to the output destination. Supplied by the
   * caller so the changelog page goes through the same write pipeline as type
   * pages (prettify, `transformRenderedPage` hook, adapter write).
   */
  writePage: (content: string) => Promise<void>;
}

/**
 * Prepends the front matter to the changelog page, as on type pages: skipped
 * when disabled in the configuration or when the formatter cannot format it.
 *
 * @param content - The rendered changelog page
 * @param formatter - The active formatter, when any
 * @param frontMatter - The `docOptions.frontMatter` setting (`false` disables it)
 * @returns The page content, with its front matter block when there is one
 */
const withChangelogFrontMatter = (
  content: string,
  formatter: GenerateChangelogPageOptions["formatter"],
  frontMatter: GenerateChangelogPageOptions["frontMatter"],
): string => {
  if (
    frontMatter === false ||
    typeof formatter?.formatMDXFrontmatter !== "function"
  ) {
    return content;
  }
  const props = { sidebar_label: CHANGELOG_PAGE_TITLE };
  const formatted = formatFrontMatterObject(
    { ...props, title: CHANGELOG_PAGE_TITLE },
    -1,
  );
  const frontMatterBlock = formatter.formatMDXFrontmatter(props, formatted);
  if (!frontMatterBlock) {
    return content;
  }
  // A formatter whose front matter includes a visible heading (title-only
  // presets, or Hugo's block followed by `# Title`) already titles the page:
  // drop the page's own first heading, or the page would start with two
  // level-1 headings.
  const body = TITLE_HEADING.test(frontMatterBlock)
    ? content.replace(LEADING_HEADING, "")
    : content;
  return `${frontMatterBlock}${MARKDOWN_EOP}${body}`;
};

/**
 * Generates the changelog page and writes it to the output directory.
 *
 * The changelog package is an optional peer dependency: when it is not
 * installed, or when any step fails, a warning is logged and the generation
 * continues without the changelog page. A changelog failure must never fail
 * the documentation generation itself.
 *
 * The page carries front matter (title, sidebar_label) formatted through the
 * active formatter — like type pages, skipped when front matter is disabled
 * or the formatter cannot format it — and is written through the
 * caller-supplied `writePage`, which routes it through the shared write
 * pipeline (prettify, `transformRenderedPage` hook, adapter write).
 *
 * @param options - The changelog page options
 *
 * @internal
 */
const generateChangelogPage = async ({
  config,
  schema,
  schemaLocation,
  tmpDir,
  isDefaultTmpDir,
  cwd,
  trusted,
  formatter,
  frontMatter,
  writePage,
}: GenerateChangelogPageOptions): Promise<void> => {
  const changelogModule = await loadChangelogModule();
  if (!changelogModule) {
    return;
  }

  try {
    // Resolve the diff module for the changelog: the configured
    // `changelog.diff` module, or none (the changelog package falls back to
    // the plain `@graphql-markdown/diff` comparison). Loaded through the
    // lightweight changelog loader, which only requires `compareSchemas`.
    let diffModule: ChangelogDiffModule | null = null;
    if (config.diff !== undefined) {
      diffModule = await loadChangelogDiffModule(config.diff);
    }

    // Schema paths only matter to the git source: a snapshot source reads its
    // own directory, so a remote schema location must not log git warnings.
    const schemaPaths =
      config.source === "snapshot" ? [] : schemaLocationToPaths(schemaLocation);
    const entries = await changelogModule.generateChangelog(
      config,
      schema,
      schemaPaths,
      tmpDir,
      diffModule,
      // Wire the runtime options core computes: the project root (so
      // `changelog.file` resolves against the same base as every other
      // relative path) and the trusted flag from config parsing (so a JS
      // config file may use an out-of-project `changelog.file` while a
      // `.graphqlrc.yml` data file may not).
      { cwd, trusted, isDefaultTmpDir },
    );
    let content = changelogModule.renderChangelog(
      entries,
      formatter as Formatter | undefined,
    );

    content = withChangelogFrontMatter(content, formatter, frontMatter);

    await writePage(content);
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    log(
      `An error occurred while generating the changelog: ${errorMessage}. The documentation is generated without the changelog page.`,
      LogLevel.warn,
    );
  }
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
    changelog,
    changelogTrusted,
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
  const differences = await checkSchemaDifferences(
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

  // The changelog page writer, shared by the skip path and the generation
  // path so the page goes through the same write pipeline either way:
  // front matter, prettify, the transformRenderedPage hook, then the adapter
  // write (see writePageOutput, also used by Renderer.writeOutput).
  const writeChangelogPage = async (): Promise<void> => {
    if (changelog === undefined || changelog === null) {
      return;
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
    await generateChangelogPage({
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
      formatter: mdxFormatter,
      frontMatter: docOptions?.frontMatter,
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
    } else if (await hasExistingOutput(outputDir, outputAdapter)) {
      log(
        `No changes detected in schema "${schemaName}": documentation not regenerated. Use --force to regenerate.`,
      );
      skipTypePages = true;
    } else {
      log(
        `No changes detected in schema "${schemaName}", but "${outputDir}" has no documentation yet: generating it.`,
      );
    }
  }

  if (skipTypePages) {
    outcome.skipped = true;
    // Tech lead decision (adversarial review, Finding 5): the changelog page
    // is always generated, regardless of the diff skip decision — the
    // changelog has its own notion of change (git history). Only type page
    // generation is skipped: the homepage, the render-files event and the
    // schema reference refresh stay skipped, and the renderer is never
    // created (its ensureDir could empty the output directory).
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
    await writeChangelogPage();
    return;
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

  // Changelog page, written at the output root after the homepage. Errors are
  // logged as warnings and never fail the generation. Written after the
  // renderer exists: its ensureDir (force-empty) must not wipe the page.
  await writeChangelogPage();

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
  // skipped next time because its schema was already recorded.
  // Capability check, not a method-name gate: any configured diff module
  // exporting `updateSchemaReference` gets its reference refreshed.
  if (
    renderFilesErrors.length === 0 &&
    differences.diffConfig !== undefined &&
    typeof differences.diffModule?.updateSchemaReference === "function"
  ) {
    await updateSchemaReference(schema, tmpDir, differences.diffConfig, {
      isDefaultTmpDir,
      // the check above already warned about an unusable folder
      quiet: true,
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
