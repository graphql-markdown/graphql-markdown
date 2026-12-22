/**
 * Loader for the optional `@graphql-markdown/changelog` package, shared by the
 * config build (which asks it to validate the `changelog` option) and by the
 * changelog page generation.
 *
 * @packageDocumentation
 */
import type {
  ChangeBadgeIndex,
  ChangelogBadgesSettings,
  ChangelogConfig,
  DiffMethodConfig,
  DiffModule,
  EntityLinkResolver,
  Formatter,
  FrontMatterOptions,
  GraphQLSchema,
  SchemaChange,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

/**
 * The diff module contract as consumed by the changelog package: only
 * `compareSchemas`, which the changelog reads to compare schema revisions
 * (falling back to the plain `@graphql-markdown/diff` comparison when the
 * module is absent or has none). Unlike the generation skip decision, the
 * changelog never calls `checkSchemaChanges`, so a module exporting only
 * `compareSchemas` is valid for the changelog.
 */
export type ChangelogDiffModule = Pick<DiffModule, "compareSchemas">;

/**
 * The optional `@graphql-markdown/changelog` package, loaded dynamically.
 * Only the exports core consumes are typed here; the package is an optional
 * peer dependency, so it is imported at runtime only when `changelog` is set.
 */
export interface ChangelogModule {
  parseChangelogConfig: (
    changelog: unknown,
    parseDiff: (rawDiff: unknown) => DiffMethodConfig | undefined,
  ) => ChangelogConfig | undefined;
  generateChangelog: (
    config: ChangelogConfig,
    schema: GraphQLSchema,
    schemaLocation: unknown,
    tmpDir: string,
    diffModule?: ChangelogDiffModule | null,
    runtime?: {
      cwd?: string;
      maxEntries?: number;
      isDefaultTmpDir?: boolean;
      trusted?: boolean;
      instanceId?: string;
    },
  ) => Promise<ChangelogEntryLike[]>;
  /** Same as `generateChangelog`, with the release information. */
  generateChangelogResult: (
    ...args: Parameters<ChangelogModule["generateChangelog"]>
  ) => Promise<ChangelogResult>;
  buildChangeBadgeIndex: (entries: ChangelogEntryLike[]) => ChangeBadgeIndex;
  /** Builds the badge index of the window of the latest release. */
  buildBadgeIndexFromWindow: (window: BadgeWindowLike) => ChangeBadgeIndex;
  /** The cap of the git history entries. */
  MAX_CHANGELOG_ENTRIES: number;
  /** The entries the badges are built from. */
  selectBadgeWindow: (
    entries: ChangelogEntryLike[],
    options: BadgeWindowOptionsLike,
  ) => BadgeWindowLike;
  renderChangelogPage: (
    entries: ChangelogEntryLike[],
    options?: {
      formatter?: Partial<Formatter>;
      frontMatter?: FrontMatterOptions | null;
      resolveLink?: EntityLinkResolver;
      badges?: BadgeWindowOptionsLike;
    },
  ) => string;
}

/**
 * Structural views of types of `@graphql-markdown/changelog`
 * (`BadgeWindowOptions`, `BadgeWindow`, `ChangelogResult`): they must match
 * the package's.
 */

/** Structural view of the badge window options of the changelog package. */
export interface BadgeWindowOptionsLike extends ChangelogBadgesSettings {
  latestRelease?: string;
}

/** Structural view of the badge window of the changelog package. */
export interface BadgeWindowLike {
  entries: ChangelogEntryLike[];
  reason?: "empty-release" | "no-changes" | "no-release";
}

/** Structural view of the result of `generateChangelogResult`. */
export interface ChangelogResult {
  entries: ChangelogEntryLike[];
  latestRelease?: string;
  source: "git" | "snapshot";
}

/** Structural view of a changelog entry, as returned by `generateChangelog`. */
export interface ChangelogEntryLike {
  ref: string;
  date: string;
  label?: string;
  release?: string;
  initial?: boolean;
  changes: SchemaChange[];
}

/** Package name of the optional changelog package. */
const CHANGELOG_MODULE = "@graphql-markdown/changelog";

/**
 * Asynchronously loads the optional `@graphql-markdown/changelog` module.
 *
 * @param quiet - Skip the "not installed" warning (the config build probes for
 *   the package; the warning is logged once, when the page is generated)
 * @returns A promise that resolves to the imported module, or undefined when
 *   the package is not installed (logs a warning unless `quiet`).
 *
 * @internal
 */
export const loadChangelogModule = async (
  quiet: boolean = false,
): Promise<ChangelogModule | undefined> => {
  // Specifier is a constant, but resolved into a variable first: tsgo's CJS
  // emit of `import(fn(x))` with rewriteRelativeImportExtensions leaves `fn`
  // unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(CHANGELOG_MODULE);
  return import(specifier).catch((error: unknown) => {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (!quiet) {
      log(
        `An error occurred while loading the changelog package "${CHANGELOG_MODULE}": ${errorMessage}. Install it to enable the changelog feature.`,
        LogLevel.warn,
      );
    }
    return undefined;
  }) as Promise<ChangelogModule | undefined>;
};
