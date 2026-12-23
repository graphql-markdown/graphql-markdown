/**
 * Shared types for the `@graphql-markdown/changelog` package.
 *
 * @module
 */

import type { DiffModule, SchemaChange } from "@graphql-markdown/types";

import type { SchemaMatcher } from "./schema/matcher.ts";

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
 * The `compareSchemas` function signature of the pluggable diff module
 * contract, extracted for internal use.
 */
export type CompareSchemasFn = NonNullable<DiffModule["compareSchemas"]>;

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
   * Whether the configuration comes from a trusted source (a JS config file)
   * rather than an untrusted data file (e.g. `.graphqlrc.yml`). Untrusted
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

/**
 * The on-disk shape of one snapshot entry file
 * (`<iso-date>-<hash>.json` in the snapshot directory).
 */
export interface SnapshotEntryFile {
  /** Entry date, as a strict ISO 8601 string. */
  date: string;
  /** Changes introduced by this schema version. */
  changes: SchemaChange[];
  /** Whether the entry was compared against an empty schema. */
  initial?: boolean;
  /** Full SDL of this schema version (the baseline for the next update). */
  sdl: string;
}

/**
 * A commit touching the schema files, as listed by `git log`.
 */
export interface GitCommit {
  /** Full commit sha. */
  sha: string;
  /** Commit date (`%cI`), as a strict ISO 8601 string. */
  date: string;
}

/**
 * The resolved context shared by the git source helpers.
 */
export interface GitContext {
  /** Absolute path of the repository root. */
  repoRoot: string;
  /** Schema paths, relative to the repository root, posix separators. */
  schemaPaths: string[];
  /** The schema paths, compiled once per run. */
  matcher: SchemaMatcher;
  /** Resolved `since` commit sha, when configured. */
  sinceSha: string | undefined;
  /** Entry label mode. */
  labels: "dates" | "tags";
  /** Maximum number of committed history entries. */
  maxEntries: number;
  /** Scratch directory for the per-revision schema extractions (per run). */
  workDir: string;
  /** Function comparing two schemas, from the configured diff module. */
  compare: CompareSchemasFn;
  /** Options forwarded to `compare`. */
  compareOptions: Record<string, unknown> | undefined;
}
