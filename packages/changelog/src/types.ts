/**
 * Shared types for the `@graphql-markdown/changelog` package.
 *
 * @module
 */

import type {
  ChangelogDiffModule,
  SchemaChange,
} from "@graphql-markdown/types";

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
