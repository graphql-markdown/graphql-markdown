/**
 * `changelog update` command: explicitly records a new entry in the changelog
 * snapshot (the `snapshot` source), meant for local or PR steps — never during
 * CI builds, so builds stay read-only and reproducible.
 *
 * The `@graphql-markdown/changelog` package is optional: it is loaded
 * dynamically, only when the command actually runs, and a missing package is
 * reported with an install hint. All output goes to stderr so piped stdout
 * stays clean.
 *
 * @module changelog-command
 */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import type {
  DiffMethodConfig,
  DiffModule,
  GraphQLMarkdownCliOptions,
  GraphQLSchema,
  LoaderOption,
  Maybe,
  Pointer,
  SchemaChange,
} from "@graphql-markdown/types";

// Commander v15 is ESM-only; this package requires Node.js >=22.12.0 which
// supports synchronous require(esm) natively. TypeScript's node16 module mode
// does not model this capability, so the error is suppressed intentionally.
// @ts-expect-error TS1378
import { Command } from "commander";

import { buildConfig, type BuildConfigContext } from "@graphql-markdown/core";
import { hasStrippableChars } from "@graphql-markdown/utils";

/** Name of the `changelog` command (default project id). */
const COMMAND = "changelog" as const;

/** Name of the documentation generation command, suggested as next step. */
const GENERATE_COMMAND = "graphql-to-doc" as const;

/** Project id selecting the default (unsuffixed) command names. */
const DEFAULT_ID = "default" as const;

/** Package name of the optional changelog package. */
const CHANGELOG_MODULE = "@graphql-markdown/changelog" as const;

/** Package name of the GraphQL package used to load the schema. */
const GRAPHQL_MODULE = "@graphql-markdown/graphql" as const;

/**
 * Message printed when the changelog uses the git source: its entries are
 * built from the repository history during documentation generation, so there
 * is nothing to update explicitly.
 */
const GIT_SOURCE_MESSAGE =
  'The changelog source is "git": entries are built automatically during documentation generation. There is nothing to update.' as const;

/**
 * The optional `@graphql-markdown/changelog` package, loaded dynamically.
 * Only the exports this command consumes are typed here; the package is an
 * optional peer dependency, so it is imported at runtime only when the
 * command runs.
 */
interface ChangelogModule {
  /** Default snapshot directory, relative to the project root. */
  DEFAULT_SNAPSHOT_DIR: string;
  /**
   * Checks whether a path stays inside the project directory (see
   * `@graphql-markdown/changelog`). Applied to the resolved snapshot
   * directory so an untrusted configuration cannot write outside the
   * project.
   */
  isWithinDirectory: (root: string, candidate: string) => boolean;
  /** Records a new snapshot entry (see `@graphql-markdown/changelog`). */
  updateSnapshot: (
    schema: GraphQLSchema,
    dir: string,
    diffModule?: DiffModule | null,
    options?: Record<string, unknown>,
  ) => Promise<ChangelogEntryLike>;
}

/** Structural view of the entry returned by `updateSnapshot`. */
interface ChangelogEntryLike {
  ref: string;
  date: string;
  label?: string;
  changes: SchemaChange[];
}

/**
 * The `@graphql-markdown/graphql` package, loaded dynamically for schema
 * loading. Only the exports this command consumes are typed here.
 */
interface GraphqlModule {
  /** Resolves the configured loaders, or `undefined` when they cannot be initialized. */
  getDocumentLoaders: (loadersList: Maybe<LoaderOption>) => Promise<unknown>;
  /** Loads the schema from its location with the resolved loaders. */
  loadSchema: (
    schemaLocation: Pointer,
    options: unknown,
  ) => Promise<GraphQLSchema>;
}

/**
 * Injectable dependencies of the command, primarily a testing seam. Every
 * member defaults to the production behavior.
 */
export interface ChangelogCommandDeps {
  /** Loads the optional `@graphql-markdown/changelog` package. */
  loadChangelogModule?: () => Promise<ChangelogModule>;
  /** Loads the `@graphql-markdown/graphql` package used to read the schema. */
  loadGraphqlModule?: () => Promise<GraphqlModule>;
  /** Loads the diff module configured in `changelog.diff`. */
  loadDiffModule?: (
    diffConfig: DiffMethodConfig,
    cwd: string,
  ) => Promise<DiffModule>;
  /** Working directory resolving relative paths. Defaults to `process.cwd()`. */
  cwd?: string;
  /** Writes a user-facing message. Defaults to stderr. */
  write?: (message: string) => void;
}

/** Writes a user-facing message to stderr. */
const defaultWrite = (message: string): void => {
  process.stderr.write(`${message}\n`);
};

/** Matches a URL scheme prefix (`data:`, `http:`, `node:`, …). */
const MODULE_SPECIFIER_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** Matches a relative path (`./` or `../`, with `/` or `\` separators). */
const RELATIVE_PATH = /^\.{1,2}[/\\]/;

const MODULE_SPECIFIER_HINT =
  'Use a bare package name or a path relative to the current working directory, starting with "./" or "../".';

/**
 * Rejects a module specifier that uses a URL scheme (`data:`, `http:`,
 * `https:`, `file:`, `node:`, …): a scheme would make `import()` execute
 * inline code or fetch a remote module.
 *
 * Also rejects specifiers containing characters the WHATWG URL parser removes
 * before scheme detection (leading/trailing C0 controls or space, embedded
 * tab/LF/CR): Node's `import()` normalizes them away, so they would bypass
 * the anchored scheme regex while still executing (e.g.
 * `" data:text/javascript,…"`).
 *
 * Defense in depth: `buildConfig` validates the `changelog.diff` specifier
 * when parsing the configuration; the import site re-checks it so no caller
 * can smuggle inline or remote code through a specifier.
 *
 * @param specifier - The module specifier to check.
 * @param option - The configuration option the specifier comes from.
 * @throws Error when the specifier uses a URL scheme, or contains leading/
 *   trailing whitespace or control characters.
 */
const assertModuleSpecifierScheme = (
  specifier: string,
  option: string,
): void => {
  // Guard first: characters the URL parser strips or removes would hide a
  // scheme from the anchored regex below while import() still executes it.
  if (hasStrippableChars(specifier)) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": leading or trailing whitespace, or control characters, are not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
  const scheme = MODULE_SPECIFIER_SCHEME.exec(specifier)?.[1];
  // A single letter is a Windows drive letter, not a URL scheme.
  if (scheme !== undefined && scheme.length > 1) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": the "${scheme}:" URL scheme is not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
};

/**
 * Resolves a module specifier for dynamic `import()`: a relative path (`./`
 * or `../`) is resolved from `cwd` and returned as a `file:` URL — `import()`
 * would otherwise resolve it from the importing module, a file inside the
 * installed CLI package, so a path set in the user's configuration would not
 * be found. Bare package names pass through untouched.
 *
 * @param specifier - The module specifier to resolve.
 * @param cwd - The working directory relative paths resolve from.
 * @returns The specifier to pass to `import()`.
 */
const resolveModuleSpecifier = (specifier: string, cwd: string): string => {
  return RELATIVE_PATH.test(specifier)
    ? pathToFileURL(resolve(cwd, specifier)).href
    : specifier;
};

/**
 * Loads the optional `@graphql-markdown/changelog` package.
 *
 * @returns The loaded module.
 * @throws Error with an install hint when the package cannot be loaded.
 */
const defaultLoadChangelogModule = async (): Promise<ChangelogModule> => {
  // Specifier kept in a variable: the package is optional, so it stays out of
  // static analysis (JSR) and is imported only when the command runs.
  // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
  // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
  const specifier: string = CHANGELOG_MODULE;
  try {
    return (await import(specifier)) as ChangelogModule;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The "${CHANGELOG_MODULE}" package is required to update the changelog snapshot but could not be loaded (${detail}). Install it (e.g. \`npm install ${CHANGELOG_MODULE}\`) and retry.`,
      { cause: error },
    );
  }
};

/**
 * Loads the `@graphql-markdown/graphql` package used to read the schema.
 *
 * @returns The loaded module.
 * @throws Error when the package cannot be loaded.
 */
const defaultLoadGraphqlModule = async (): Promise<GraphqlModule> => {
  const specifier: string = GRAPHQL_MODULE;
  try {
    return (await import(specifier)) as GraphqlModule;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Cannot load module "${GRAPHQL_MODULE}", required to read the schema: ${detail}`,
      { cause: error },
    );
  }
};

/**
 * Loads the diff module configured in `changelog.diff`.
 *
 * The module must export a `compareSchemas` function, matching the
 * requirement core's `loadChangelogDiffModule` enforces: with the same
 * config, `changelog update` and docs generation must use the same
 * comparator, so a module lacking `compareSchemas` is rejected here too
 * instead of silently falling back to the default comparison.
 *
 * @param diffConfig - The `changelog.diff` configuration.
 * @param cwd - The working directory relative module paths resolve from.
 * @returns The loaded module.
 * @throws Error when the module cannot be loaded or does not export `compareSchemas`.
 */
const defaultLoadDiffModule = async (
  diffConfig: DiffMethodConfig,
  cwd: string,
): Promise<DiffModule> => {
  assertModuleSpecifierScheme(diffConfig.module, "changelog.diff.module");
  const specifier = resolveModuleSpecifier(diffConfig.module, cwd);
  let mod: DiffModule;
  try {
    mod = (await import(specifier)) as DiffModule;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Cannot find module '${diffConfig.module}' configured in "changelog.diff": ${detail}`,
      { cause: error },
    );
  }
  if (typeof mod.compareSchemas !== "function") {
    throw new TypeError(
      `Module '${diffConfig.module}' does not export a 'compareSchemas' function: it is not a valid changelog diff module.`,
    );
  }
  return mod;
};

/**
 * Tells whether the options select the default project id (unsuffixed
 * command names), mirroring `getGraphQLMarkdownCli`.
 */
const isDefaultId = (options: GraphQLMarkdownCliOptions): boolean => {
  return !("id" in options) || options.id === DEFAULT_ID;
};

/**
 * Loads the schema for `changelog update`. buildConfig already validated the
 * loader specifiers while parsing the configuration, and this command always
 * resolves its configuration through buildConfig, so the import-site
 * re-validation core does for programmatic callers is not repeated here.
 *
 * @param config - The resolved configuration.
 * @param deps - Injectable dependencies (graphql module loader).
 * @returns The loaded schema.
 * @throws Error when the GraphQL document loaders cannot be created.
 */
const loadUpdateSchema = async (
  config: Awaited<ReturnType<typeof buildConfig>>,
  deps: ChangelogCommandDeps,
): Promise<GraphQLSchema> => {
  const loadGraphqlModule = deps.loadGraphqlModule ?? defaultLoadGraphqlModule;
  const graphql = await loadGraphqlModule();
  const loaders = await graphql.getDocumentLoaders(config.loaders);
  if (!loaders) {
    throw new Error(
      "An error occurred while loading GraphQL loader.\nCheck your dependencies and configuration.",
    );
  }
  return graphql.loadSchema(config.schemaLocation, loaders);
};

/**
 * Resolves the diff module for `changelog update`: the configured
 * `changelog.diff` module, or none — the changelog package then falls back to
 * the plain `@graphql-markdown/diff` comparison.
 *
 * @param diff - The configured `changelog.diff`, when any.
 * @param cwd - The project directory.
 * @param deps - Injectable dependencies (diff module loader).
 * @returns The loaded diff module, or `null` for the default comparison.
 */
const loadUpdateDiffModule = async (
  diff: DiffMethodConfig | undefined,
  cwd: string,
  deps: ChangelogCommandDeps,
): Promise<DiffModule | null> => {
  if (diff === undefined) {
    return null;
  }
  const loadDiffModule = deps.loadDiffModule ?? defaultLoadDiffModule;
  return loadDiffModule(diff, cwd);
};

/**
 * Runs `changelog update`: resolves the configuration, then records a new
 * snapshot entry when the changelog uses the snapshot source.
 *
 * - `changelog.source: "git"` (the default when `changelog` is set): a
 *   message explains that git entries update automatically during generation.
 * - `changelog.source: "snapshot"`: a new snapshot entry is recorded.
 * - No `changelog` configuration: a new entry is recorded only when the
 *   snapshot directory already exists; otherwise a guidance message is
 *   printed and the exit code is set to 1.
 *
 * @param options - The project options (id, programmatic configuration).
 * @param context - Internal context forwarded to `buildConfig` (telemetry trigger).
 * @param deps - Injectable dependencies (module loaders, cwd, output).
 * @throws Error when the update cannot be performed (missing package,
 *   unreadable configuration or schema, diff module or snapshot failure).
 */
export const runChangelogUpdate = async (
  options: GraphQLMarkdownCliOptions,
  context?: BuildConfigContext,
  deps: ChangelogCommandDeps = {},
): Promise<void> => {
  const cwd = deps.cwd ?? process.cwd();
  const write = deps.write ?? defaultWrite;

  const config = await buildConfig(options, undefined, options.id, context);
  const changelog = config.changelog ?? undefined;

  // The git source builds its entries from the repository history during
  // documentation generation: there is nothing to update explicitly. This is
  // also the default when `changelog` is set without a `source`.
  if (changelog !== undefined && changelog.source !== "snapshot") {
    write(GIT_SOURCE_MESSAGE);
    return;
  }

  const loadChangelogModule =
    deps.loadChangelogModule ?? defaultLoadChangelogModule;
  const changelogModule = await loadChangelogModule();

  const dir = resolve(
    cwd,
    changelog?.file ?? changelogModule.DEFAULT_SNAPSHOT_DIR,
  );

  // Same guard as the changelog package's `generateChangelog`: an untrusted
  // configuration source (e.g. a `.graphqlrc.yml` data file) must not point
  // the snapshot directory outside the project — no `..` traversal, no
  // absolute paths escaping the project directory — or this command would
  // write snapshot JSON files outside the project. Trusted sources (JS
  // config files, `changelogTrusted` from `buildConfig`) may use any path,
  // mirroring what documentation generation allows. Fail closed: without
  // the flag, the configuration is treated as untrusted.
  if (
    config.changelogTrusted !== true &&
    !changelogModule.isWithinDirectory(cwd, dir)
  ) {
    throw new Error(
      `Invalid "changelog.file" ${JSON.stringify(changelog?.file ?? changelogModule.DEFAULT_SNAPSHOT_DIR)}: the snapshot directory must stay inside the project directory (use a relative path without ".." traversal). Absolute paths outside the project are only allowed from a trusted configuration source.`,
    );
  }

  // No changelog configured: update only when a snapshot directory already
  // exists; otherwise explain how to enable the snapshot source.
  if (changelog === undefined && !existsSync(dir)) {
    write(
      `No changelog is configured and no snapshot directory exists at "${dir}". Set \`changelog: { source: "snapshot" }\` (and optionally \`changelog.file\`) in the GraphQL Config, or create the directory, then retry.`,
    );
    process.exitCode = 1;
    return;
  }

  const schema = await loadUpdateSchema(config, deps);

  const diffModule = await loadUpdateDiffModule(changelog?.diff, cwd, deps);

  const entry = await changelogModule.updateSnapshot(
    schema,
    dir,
    diffModule,
    changelog?.diff?.options,
  );

  const count = entry.changes.length;
  if (count === 0) {
    write(
      `No schema changes since "${entry.ref}"; nothing written to "${dir}".`,
    );
    return;
  }
  write(
    `Changelog snapshot updated: "${entry.ref}" (${count} ${count === 1 ? "change" : "changes"}) written to "${dir}".`,
  );
  const generateCommand = isDefaultId(options)
    ? GENERATE_COMMAND
    : `${GENERATE_COMMAND}:${options.id!}`;
  write(
    `Run \`gqlmd ${generateCommand}\` to regenerate the documentation with the new entry.`,
  );
};

/**
 * Builds the `changelog` command with its nested `update` subcommand.
 *
 * @param options - The project options (id, programmatic configuration).
 * @param context - Internal context forwarded to `buildConfig` (telemetry trigger).
 * @param deps - Injectable dependencies (module loaders, cwd, output), for tests.
 * @returns The configured command.
 *
 * @example
 * ```typescript
 * program.addCommand(getChangelogCommand({ id: "default" }, { trigger: "cli" }));
 * // gqlmd changelog update
 * ```
 */
export const getChangelogCommand = (
  options: GraphQLMarkdownCliOptions,
  context?: BuildConfigContext,
  deps?: ChangelogCommandDeps,
): Command => {
  const name = isDefaultId(options) ? COMMAND : `${COMMAND}:${options.id!}`;

  const command = new Command(name).description(
    'Manage the schema changelog ("what changed in the API")',
  );

  command
    .command("update")
    .description(
      "Record a new entry in the changelog snapshot (snapshot source only)",
    )
    .action(async () => {
      const write = deps?.write ?? defaultWrite;
      try {
        await runChangelogUpdate(options, context, deps);
      } catch (error: unknown) {
        write(
          `Error: ${error instanceof Error ? error.message : String(error)}`,
        );
        process.exitCode = 1;
      }
    });

  return command;
};
