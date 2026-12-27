/**
 * Shared types for the `@graphql-markdown/changelog` package.
 *
 * @module
 */

import type {
  ChangelogDiffModule,
  SchemaChange,
} from "@graphql-markdown/types";

import type { SchemaMatcher } from "./schema/matcher.ts";

export type {
  ChangelogEntry,
  ChangelogRuntimeOptions,
} from "@graphql-markdown/types";

/**
 * The `compareSchemas` function signature of the pluggable diff module
 * contract, extracted for internal use.
 */
export type CompareSchemasFn = NonNullable<
  ChangelogDiffModule["compareSchemas"]
>;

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
  /** File names of the entries this one follows, empty for the first one. */
  parents?: string[];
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
  /** The folder relative schema locations start from. */
  cwd: string;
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
  /**
   * isomorphic-git's object cache, shared by every read of one run so that pack
   * files are parsed once. It is never reused by another run: the repository
   * may have changed.
   */
  cache: object;
}
