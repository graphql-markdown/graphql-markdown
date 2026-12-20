/**
 * Changelog page generation: loads the optional `@graphql-markdown/changelog`
 * package, builds the entries, renders the page and hands it to the caller's
 * writer. Core only wires this into the generation run.
 *
 * @packageDocumentation
 */
import type {
  ChangelogConfig,
  DiffMethodConfig,
  DiffModule,
  Formatter,
  FrontMatterOptions,
  GraphQLSchema,
  Maybe,
  SchemaChange,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import {
  formatFrontMatterObject,
  MARKDOWN_EOP,
  runtimeModuleSpecifier,
} from "@graphql-markdown/utils";

import { validateModuleSpecifierScheme } from "./config.ts";
import { DiffModuleLoadError } from "./diff.ts";

/** Schema location once the configuration is loaded: one source or a list. */
type SchemaLocation = string[] | string;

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
export const CHANGELOG_PAGE_NAME = "changelog";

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
const loadChangelogModule = async (): Promise<ChangelogModule | undefined> => {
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
export const generateChangelogPage = async ({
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
