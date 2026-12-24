/**
 * Changelog type definitions for GraphQL-Markdown.
 * Contains the configuration type for the schema changelog feature
 * (the optional `@graphql-markdown/changelog` package), which generates a
 * "what changed in the API" page from git history or snapshot files.
 *
 * @packageDocumentation
 */

import type { DiffMethodConfig } from "./diff.ts";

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
