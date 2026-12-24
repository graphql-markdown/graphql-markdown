/**
 * Changelog entry loading: loads the optional `@graphql-markdown/changelog`
 * package and builds the entries that the page writer renders.
 *
 * @packageDocumentation
 */
import type {
  ChangelogConfig,
  ChangelogDiffModule,
  ChangelogEntry,
  DiffMethodConfig,
  GraphQLSchema,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import { validateModuleSpecifierScheme } from "../config/validation.ts";
import { DiffModuleLoadError } from "../diff/errors.ts";
import { loadChangelogModule } from "./loader.ts";

/** Schema location once the configuration is loaded: one source or a list. */
type SchemaLocation = string[] | string;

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
 * Exported for the CLI's `changelog update`, so the command and the docs
 * generation load the same comparator.
 *
 * @param config - The diff method configuration naming the module to load.
 * @param cwd - The directory a relative module path is resolved from;
 *   defaults to the process working directory.
 * @returns The loaded module, typed against the {@link ChangelogDiffModule} contract.
 * @throws Error when the module cannot be loaded or does not export `compareSchemas`.
 */
export const loadChangelogDiffModule = async (
  config: DiffMethodConfig,
  cwd?: string,
): Promise<ChangelogDiffModule> => {
  // Defense in depth: buildConfig validates the specifier during config
  // parsing, but GeneratorOptions can be passed programmatically, bypassing
  // it. A URL scheme would make import() execute inline or remote code;
  // absolute paths stay allowed for programmatic use.
  validateModuleSpecifierScheme(config.module, "changelog.diff.module");

  // Specifier is only known at runtime (user-configured diff module).
  // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
  // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(config.module, undefined, cwd);

  let mod: ChangelogDiffModule;
  try {
    mod = (await import(specifier)) as ChangelogDiffModule;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new DiffModuleLoadError(config.module, message, {
      cause: error,
      setting: "changelog.diff",
    });
  }

  if (typeof mod.compareSchemas !== "function") {
    throw new TypeError(
      `Module '${config.module}' configured in "changelog.diff" does not export a 'compareSchemas' function: it is not a valid changelog diff module.`,
    );
  }

  return mod;
};

/**
 * Logs the warning for a failed changelog step.
 *
 * @param error - The caught error
 *
 * @internal
 */
export const warnChangelogFailure = (error: unknown): void => {
  const errorMessage = error instanceof Error ? error.message : String(error);
  // Most messages are full sentences already.
  const reason = errorMessage.endsWith(".")
    ? errorMessage.slice(0, -1)
    : errorMessage;
  log(
    `An error occurred while generating the changelog: ${reason}. The documentation is generated, but the changelog page is not written.`,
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
   * Whether the `changelog` configuration comes from a trusted source
   * (Docusaurus plugin options, or options passed in code) rather than a
   * GraphQL Config file, in any format, as computed by `buildConfig` (`changelogTrusted`).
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
  /**
   * Called with the release information of the entries when the changelog
   * package provides it (`generateChangelogResult`).
   */
  onReleaseInfo?: (info: ChangelogReleaseInfo) => void;
}

/** The release information of the loaded entries. */
export interface ChangelogReleaseInfo {
  /** The newest tag reachable from HEAD (git source), when any. */
  latestRelease?: string;
  /** The source the entries come from. */
  source: "git" | "snapshot";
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
  onReleaseInfo,
}: LoadChangelogEntriesOptions): Promise<ChangelogEntry[] | undefined> => {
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

    const result = await changelogModule.generateChangelogResult(
      config,
      schema,
      // The package reduces the location to repository paths (git source).
      schemaLocation,
      tmpDir,
      diffModule,
      // Wire the runtime options core computes: the project root (so
      // `changelog.file` resolves against the same base as every other
      // relative path) and the trusted flag from config parsing (so options
      // passed in code may use an out-of-project `changelog.file` while a
      // GraphQL Config file may not).
      { cwd, trusted, isDefaultTmpDir, instanceId },
    );
    onReleaseInfo?.({
      ...(result.latestRelease === undefined
        ? {}
        : { latestRelease: result.latestRelease }),
      source: result.source,
    });
    return result.entries;
  } catch (error: unknown) {
    warnChangelogFailure(error);
    return undefined;
  }
};
