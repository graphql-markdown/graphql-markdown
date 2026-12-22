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
  EntityLinkResolver,
  Formatter,
  FrontMatterOptions,
  GraphQLSchema,
  Maybe,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import { validateModuleSpecifierScheme } from "../config/validation.ts";
import { DiffModuleLoadError } from "../diff/errors.ts";
import {
  loadChangelogModule,
  type ChangelogDiffModule,
  type ChangelogEntryLike,
} from "./loader.ts";

/** Schema location once the configuration is loaded: one source or a list. */
type SchemaLocation = string[] | string;

/** Output file name of the generated changelog page (without extension). */
export const CHANGELOG_PAGE_NAME = "changelog";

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
 * Logs the warning for a failed changelog step.
 *
 * @param error - The caught error
 */
const warnChangelogFailure = (error: unknown): void => {
  const errorMessage = error instanceof Error ? error.message : String(error);
  log(
    `An error occurred while generating the changelog: ${errorMessage}. The documentation is generated without the changelog page.`,
    LogLevel.warn,
  );
};

/**
 * Options for {@link loadChangelogEntries}.
 */
interface LoadChangelogEntriesOptions {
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
  /**
   * The project instance id (`config.id`), forwarded as `runtime.instanceId`
   * so the default snapshot directory is per instance.
   */
  instanceId?: string;
}

/**
 * Options for {@link writeChangelogPage}.
 */
interface WriteChangelogPageOptions {
  /** The entries returned by {@link loadChangelogEntries} */
  entries: ChangelogEntryLike[];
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
  /**
   * Links the types and directives named in change messages to their
   * documentation page. Absent when the printer's link options are not
   * available.
   */
  resolveLink?: EntityLinkResolver;
}

/**
 * Loads the changelog entries.
 *
 * The changelog package is an optional peer dependency: when it is not
 * installed, or when any step fails, a warning is logged and `undefined` is
 * returned so the generation continues without the changelog page. A
 * changelog failure must never fail the documentation generation itself.
 *
 * @param options - The changelog entries options
 * @returns The entries, or `undefined` when they could not be loaded
 *
 * @internal
 */
export const loadChangelogEntries = async ({
  config,
  schema,
  schemaLocation,
  tmpDir,
  isDefaultTmpDir,
  cwd,
  trusted,
  instanceId,
}: LoadChangelogEntriesOptions): Promise<ChangelogEntryLike[] | undefined> => {
  const changelogModule = await loadChangelogModule();
  if (!changelogModule) {
    return undefined;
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

    return await changelogModule.generateChangelog(
      config,
      schema,
      // The package reduces the location to repository paths (git source).
      schemaLocation,
      tmpDir,
      diffModule,
      // Wire the runtime options core computes: the project root (so
      // `changelog.file` resolves against the same base as every other
      // relative path) and the trusted flag from config parsing (so a JS
      // config file may use an out-of-project `changelog.file` while a
      // `.graphqlrc.yml` data file may not).
      { cwd, trusted, isDefaultTmpDir, instanceId },
    );
  } catch (error: unknown) {
    warnChangelogFailure(error);
    return undefined;
  }
};

/**
 * Renders the changelog page from the given entries and writes it.
 *
 * The page carries front matter (title, sidebar_label) formatted through the
 * active formatter — like type pages, skipped when front matter is disabled
 * or the formatter cannot format it — and is written through the
 * caller-supplied `writePage`, which routes it through the shared write
 * pipeline (prettify, `transformRenderedPage` hook, adapter write). A failure
 * is logged as a warning and never fails the generation.
 *
 * @param options - The changelog page options
 * @returns `true` when the page was written, `false` when it was not
 *
 * @internal
 */
export const writeChangelogPage = async ({
  entries,
  formatter,
  frontMatter,
  writePage,
  resolveLink,
}: WriteChangelogPageOptions): Promise<boolean> => {
  const changelogModule = await loadChangelogModule();
  if (!changelogModule) {
    return false;
  }

  try {
    const content = changelogModule.renderChangelogPage(entries, {
      formatter,
      frontMatter,
      resolveLink,
    });

    await writePage(content);
    return true;
  } catch (error: unknown) {
    warnChangelogFailure(error);
    return false;
  }
};
