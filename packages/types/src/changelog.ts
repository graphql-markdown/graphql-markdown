/**
 * Changelog type definitions for GraphQL-Markdown.
 * Contains the configuration type for the schema changelog feature, and the
 * contract of the optional `@graphql-markdown/changelog` package, which
 * generates a "what changed in the API" page from git history or snapshot
 * files.
 *
 * @packageDocumentation
 */

import type { FrontMatterOptions } from "./core.ts";
import type {
  ChangeBadgeIndex,
  DiffMethodConfig,
  DiffModule,
  SchemaChange,
} from "./diff.ts";
import type { Formatter } from "./formatter.ts";
import type { GraphQLSchema } from "./graphql.ts";

/**
 * Object form of `changelog.badges`.
 */
export interface ChangelogBadgesSettings {
  /**
   * The window of the badges: the newest changelog `"entry"` with changes, or
   * the latest `"release"` (newest git tag reachable from HEAD).
   */
  latest: "entry" | "release";
  /**
   * With `latest: "release"`, also badge the changes committed after the
   * latest release (including the working tree). Defaults to `false`.
   */
  includeUnreleased?: boolean;
}

/**
 * Configuration for the schema changelog feature.
 *
 * @remarks
 * Runtime constraints that the type system cannot express: `since` and
 * `file` must be non-empty strings when set, and `diff` must be a valid
 * {@link DiffMethodConfig} object (non-empty `module` and `method`, no
 * `NONE`/`FORCE` method). Core's `buildConfig` rejects configurations
 * violating these rules.
 */
export interface ChangelogConfig {
  /** Source of changelog history. Defaults to `"git"`. */
  source?: "git" | "snapshot";
  /** Oldest git ref to include (tag or commit sha) */
  since?: string;
  /** Entry label format. Defaults to `"tags"`. */
  labels?: "dates" | "tags";
  /**
   * Diff module config used to compare schema versions.
   * Defaults to plain `@graphql-markdown/diff` (no rules).
   */
  diff?: DiffMethodConfig;
  /** Snapshot directory (for `source: "snapshot"`) */
  file?: string;
  /**
   * Show "new" and "updated" badges on the types and members changed in the
   * latest schema version. Defaults to `false`; `true` is
   * `{ latest: "entry" }`.
   */
  badges?: ChangelogBadgesSettings | boolean;
}

/**
 * Resolves a top-level entity name (a type, or a directive written with its
 * leading `@`) or a root field coordinate (an operation) to the URL of its
 * documentation page.
 *
 * @param entityName - The name, e.g. `Project`, `@deprecated` or `Query.user`
 * @returns The page URL, or `undefined` when the entity has no page (removed
 *   from the schema, built-in, or not documented)
 */
export type EntityLinkResolver = (entityName: string) => string | undefined;

/**
 * One changelog entry: the changes introduced by a single schema revision.
 *
 * Entries are returned newest first by {@link generateChangelog} and rendered
 * newest first by `renderChangelog`.
 */
export interface ChangelogEntry {
  /** Revision identifier: the commit sha (git source) or the snapshot file id. */
  ref: string;
  /** Revision date, as a strict ISO 8601 string. */
  date: string;
  /** Display label: the git tag pointing at the commit, or the commit date. */
  label?: string;
  /**
   * The release (tag name) the entry belongs to: the earliest tag, reachable
   * from HEAD, whose history contains the entry commit. Unset when the entry
   * is untagged (committed after the newest tag, the working-tree
   * "Unreleased" entry, or any snapshot entry). Independent of the `changelog.labels` setting.
   */
  release?: string;
  /** Changes introduced by this revision, in the structural format. */
  changes: SchemaChange[];
  /**
   * Set when the entry was compared against an empty schema (the first
   * schema revision ever): everything in it is an addition, so it is not a
   * meaningful source of badges.
   */
  initial?: boolean;
}

/**
 * Runtime options for {@link generateChangelog}, separate from the user
 * configuration ({@link ChangelogConfig} from `@graphql-markdown/types`).
 */
export interface ChangelogRuntimeOptions {
  /**
   * Directory git commands run from (the project root). Defaults to
   * `process.cwd()`. The repository root is resolved from it with
   * `git rev-parse --show-toplevel`, so a subdirectory works too.
   */
  cwd?: string;
  /**
   * Maximum number of committed history entries, defaulting to
   * `MAX_CHANGELOG_ENTRIES`. Primarily a testing seam; production callers
   * should rely on the constant.
   */
  maxEntries?: number;
  /**
   * Whether `tmpDir` is the default cache folder chosen by core. When true,
   * the changelog cache directory is validated with `ensureSafeDir`
   * (`@graphql-markdown/utils`) before being read or written (cache poisoning
   * protection). Defaults to `false`.
   */
  isDefaultTmpDir?: boolean;
  /**
   * Whether the configuration comes from a trusted source (Docusaurus plugin
   * options, or options passed in code) rather than a GraphQL Config file,
   * untrusted whatever its format. Untrusted
   * configurations get a strict `changelog.file`: it must resolve inside the
   * project directory (no absolute paths outside it, no `..` traversal).
   * Defaults to `false` (strict).
   */
  trusted?: boolean;
  /**
   * The project instance id (`default` when unset). It selects the default
   * snapshot directory when `changelog.file` is not set, so instances do not
   * share one (see `defaultSnapshotDir`).
   */
  instanceId?: string;
}

/** Why the badge window is empty or fell back to the newest entry. */
export type BadgeWindowReason =
  /** The latest release has no changelog entry, hence no schema change. */
  | "empty-release"
  /** No entry has any change, or the newest one is the `initial` entry. */
  | "no-changes"
  /** `latest: "release"` but no git tag is reachable (or no release info). */
  | "no-release";

/** Options of {@link selectBadgeWindow}. */
export interface BadgeWindowOptions extends ChangelogBadgesSettings {
  /** The newest tag reachable from HEAD (git source), when any. */
  latestRelease?: string;
}

/** The entries the badges are built from. */
export interface BadgeWindow {
  /** The window entries, newest first. */
  entries: ChangelogEntry[];
  /** Set when the window is empty, or when it fell back to the newest entry. */
  reason?: BadgeWindowReason;
}

/** Options of {@link renderChangelogPage}. */
export interface ChangelogPageOptions {
  /** The active formatter, when any */
  formatter?: Partial<Formatter>;
  /** The `docOptions.frontMatter` setting (`false` disables the front matter) */
  frontMatter?: FrontMatterOptions | null;
  /** Links the types and directives named in change messages to their page */
  resolveLink?: EntityLinkResolver;
  /**
   * The change badge settings and latest release, when the badges are on: the
   * entries the badges cover are then marked on the page (same selection as
   * the badge index, see {@link selectBadgedEntries}).
   */
  badges?: BadgeWindowOptions;
}

/** The changelog entries with the release information of the git source. */
export interface ChangelogResult {
  /** The entries, newest first. */
  entries: ChangelogEntry[];
  /** The newest tag reachable from HEAD (git source), when any. */
  latestRelease?: string;
  /** Whether a tag is reachable from HEAD (always `false` for a snapshot). */
  hasTags: boolean;
  /** The source the entries come from. */
  source: "git" | "snapshot";
}

/**
 * The part of the {@link DiffModule} contract the changelog consumes: only
 * `compareSchemas` (falling back to the plain `@graphql-markdown/diff`
 * comparison when the module is absent or has none). The changelog never
 * calls `checkSchemaChanges`, so a module exporting only `compareSchemas` is
 * valid for the changelog.
 */
export type ChangelogDiffModule = Pick<DiffModule, "compareSchemas">;

/** Options of the `getGitHistory` function of `@graphql-markdown/git-diff`. */
export interface GitHistoryOptions {
  /** The current (working-tree) schema. */
  schema: GraphQLSchema;
  /**
   * The configured schema location (one location or a list): the files it
   * selects are read, globs and `!` exclusions included, and URLs are skipped
   * with a warning.
   */
  schemaLocation: unknown;
  /** The directory git commands run from. */
  cwd: string;
  /** The tool cache directory, holding the history cache. */
  tmpDir: string;
  /**
   * Whether `tmpDir` is the default cache folder chosen by core; when true, the
   * cache directory is validated with `ensureSafeDir` from
   * `@graphql-markdown/utils` before being read or written.
   */
  isDefaultTmpDir?: boolean;
  /** Oldest git ref to include (tag or commit sha). */
  since?: string;
  /** Entry label format. Defaults to `"tags"`. */
  labels?: "dates" | "tags";
  /** The maximum number of committed history entries. */
  maxEntries: number;
  /**
   * Compares two schema revisions. Defaults to `compareSchemas` of
   * `@graphql-markdown/diff`. Without `compareModule`, a given `compare` cannot
   * be identified, so the committed history is not cached.
   */
  compare?: NonNullable<DiffModule["compareSchemas"]>;
  /**
   * The configured module `compare` comes from. Its options are passed to
   * `compare`, and it identifies `compare` in the cache key, so changing the
   * module or its options recomputes the history.
   */
  compareModule?: DiffMethodConfig;
}

/** The history of a schema read from git. */
export interface GitHistory {
  /** The entries, newest first. */
  entries: ChangelogEntry[];
  /** The newest tag reachable from HEAD, when any. */
  latestRelease: string | undefined;
  /** Whether at least one tag is reachable from HEAD. */
  hasTags: boolean;
}

/**
 * Contract of the optional `@graphql-markdown/git-diff` package, which the
 * changelog loads for its `"git"` source.
 */
export interface GitDiffModule {
  /**
   * Builds the history from the commits touching the schema files, with an
   * "Unreleased" entry when the working tree differs from HEAD.
   */
  getGitHistory: (options: GitHistoryOptions) => Promise<GitHistory>;
}

/**
 * Contract of the optional `@graphql-markdown/changelog` package, which core
 * and the CLI load dynamically (with `changelog` set) without depending on it.
 */
export interface ChangelogModule {
  /** Validates and normalizes the `changelog` option. */
  parseChangelogConfig: (
    changelog: unknown,
    parseDiff: (rawDiff: unknown) => DiffMethodConfig | undefined,
  ) => ChangelogConfig | undefined;
  /** Generates the changelog entries, newest first. */
  generateChangelog: (
    config: ChangelogConfig,
    schema: GraphQLSchema,
    schemaLocation: unknown,
    tmpDir: string,
    diffModule?: ChangelogDiffModule | null,
    runtime?: ChangelogRuntimeOptions,
  ) => Promise<ChangelogEntry[]>;
  /** Same as `generateChangelog`, with the release information. */
  generateChangelogResult: (
    ...args: Parameters<ChangelogModule["generateChangelog"]>
  ) => Promise<ChangelogResult>;
  /** Builds the badge index of the window selected by the options. */
  buildChangeBadgeIndex: (
    entries: readonly ChangelogEntry[],
    options?: BadgeWindowOptions,
  ) => ChangeBadgeIndex;
  /** Builds the badge index of a window. */
  buildBadgeIndexFromWindow: (window: BadgeWindow) => ChangeBadgeIndex;
  /** The cap of the git history entries. */
  MAX_CHANGELOG_ENTRIES: number;
  /** Selects the entries the badges are built from. */
  selectBadgeWindow: (
    entries: readonly ChangelogEntry[],
    options?: BadgeWindowOptions,
  ) => BadgeWindow;
  /** Renders the changelog page. */
  renderChangelogPage: (
    entries: ChangelogEntry[],
    options?: ChangelogPageOptions,
  ) => string;
  /**
   * Resolves the snapshot directory of a configuration, rejecting one that
   * leaves the project directory where that is not allowed.
   */
  resolveSnapshotDir: (
    config: ChangelogConfig,
    cwd: string,
    trusted: boolean,
    instanceId?: string,
  ) => Promise<string>;
  /**
   * Records a new snapshot entry. `checkDir` rejects when `dir` may not be
   * used; it is called before `dir` is used and again just before the write.
   */
  updateSnapshot: (
    schema: GraphQLSchema,
    dir: string,
    diffModule?: ChangelogDiffModule | null,
    options?: Record<string, unknown>,
    checkDir?: () => Promise<unknown>,
  ) => Promise<ChangelogEntry>;
}
