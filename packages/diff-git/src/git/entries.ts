/**
 * Builds the committed history entries of the git source, newest first.
 *
 * @module
 */

import { log, LogLevel } from "@graphql-markdown/logger";
import type { GraphQLSchema } from "@graphql-markdown/types";

import { MAX_LOADED_REVISIONS } from "./limits.ts";
import { walkSchemaCommits, type WalkEnd } from "./log.ts";
import { findValidSchema, loadRevision } from "./revision.ts";
import { computeLabel, listTagsByCommit } from "./tags.ts";
import { emptySchema } from "../schema/loader.ts";
import type { ChangelogEntry, GitCommit, GitContext } from "../types.ts";

/** Length of the abbreviated commit sha shown in messages. */
const SHORT_SHA_LENGTH: number = 7;

/** A commit and its schema. */
interface Revision {
  commit: GitCommit;
  schema: GraphQLSchema;
}

/** The tags and releases of the commits. */
interface TagInfo {
  releaseByCommit: Map<string, string>;
  tagsByCommit: Map<string, string[]>;
}

/** The committed entries and what left older history out, when anything did. */
export interface CommittedEntries {
  /** The entries, newest first, at most `maxEntries`. */
  entries: ChangelogEntry[];
  /**
   * `"entries"` for the entry cap, `"commits"` for the walk bound, `"loads"`
   * for the bound on loaded revisions.
   */
  truncatedBy: "commits" | "entries" | "loads" | undefined;
}

/**
 * Builds the entry of a revision. A file change without a schema change
 * (comments, formatting) is only worth an entry when it is the initial or a
 * tagged revision.
 *
 * @param ctx - The git context
 * @param revision - The revision of the entry
 * @param previous - The previous valid schema
 * @param info - Whether it is the initial revision, and the tags
 * @returns A promise resolving to the entry, or `undefined` when not listed
 */
const buildEntry = async (
  ctx: GitContext,
  { commit, schema }: Revision,
  previous: GraphQLSchema,
  { initial, releaseByCommit, tagsByCommit }: TagInfo & { initial: boolean },
): Promise<ChangelogEntry | undefined> => {
  const changes = await ctx.compare(previous, schema, ctx.compareOptions);
  if (changes.length === 0 && !initial && !tagsByCommit.has(commit.sha)) {
    return undefined;
  }
  const release = releaseByCommit.get(commit.sha);
  return {
    ref: commit.sha,
    date: commit.date,
    label: computeLabel(ctx, commit, tagsByCommit),
    ...(release === undefined ? {} : { release }),
    changes,
    ...(initial ? { initial } : {}),
  };
};

/**
 * Warns that a commit gets no entry because no schema can be compared with it.
 *
 * @param sha - The commit sha
 */
const warnNoBaseline = (sha: string): void => {
  log(
    `The changelog lists no entry for the revision ${sha.slice(0, SHORT_SHA_LENGTH)}: no valid schema was found in the commits before it to compare it with.`,
    LogLevel.warn,
  );
};

/**
 * Builds the entry of the oldest valid revision: it is compared with the
 * schema where the walk stopped, or with an empty schema at the start of the
 * history. When the walk bound stopped at an invalid revision, an older one is
 * looked for, and a warning names the revision when none is found. When the
 * `since` revision is invalid, the oldest valid revision is the baseline and
 * gets no entry.
 *
 * @param ctx - The git context
 * @param oldest - The oldest valid revision
 * @param end - Where the walk stopped
 * @param info - The tags
 * @returns A promise resolving to the entry, or `undefined` when not listed
 */
const buildOldestEntry = async (
  ctx: GitContext,
  oldest: Revision,
  { baselineSha, bounded }: WalkEnd,
  info: TagInfo,
): Promise<ChangelogEntry | undefined> => {
  if (baselineSha === undefined) {
    return buildEntry(ctx, oldest, emptySchema(), { ...info, initial: true });
  }
  const baseline = await loadRevision(ctx, baselineSha);
  if (baseline !== undefined) {
    return buildEntry(ctx, oldest, baseline, { ...info, initial: false });
  }
  if (!bounded) {
    return undefined;
  }
  const older = await findValidSchema(ctx, baselineSha);
  if (older.reachedStart) {
    return buildEntry(ctx, oldest, emptySchema(), { ...info, initial: true });
  }
  if (older.schema === undefined) {
    warnNoBaseline(oldest.commit.sha);
    return undefined;
  }
  return buildEntry(ctx, oldest, older.schema, { ...info, initial: false });
};

/**
 * Walks the history newest first and builds an entry for each revision,
 * compared with the previous valid one, until `maxEntries` entries are built
 * and an older one exists, or {@link MAX_LOADED_REVISIONS} revisions are
 * loaded and older commits remain. Only two schemas are held in memory at a
 * time.
 *
 * A revision that cannot be loaded gets no entry: the next one is compared
 * with the last revision that loaded.
 *
 * @param ctx - The git context
 * @param releaseByCommit - The release (tag name) of each commit, when tagged
 * @returns A promise resolving to the entries and the truncation
 */
export const computeCommittedEntries = async (
  ctx: GitContext,
  releaseByCommit: Map<string, string>,
): Promise<CommittedEntries> => {
  // One batched tag listing for all entries.
  const info: TagInfo = {
    releaseByCommit,
    tagsByCommit: await listTagsByCommit(ctx.repoRoot, ctx.cache),
  };
  const walk = walkSchemaCommits(
    ctx.repoRoot,
    ctx.matcher,
    ctx.sinceSha,
    ctx.cache,
  );
  const entries: ChangelogEntry[] = [];
  const keep = (entry: ChangelogEntry | undefined): void => {
    if (entry !== undefined) {
      entries.push(entry);
    }
  };
  const capped = (): CommittedEntries => {
    return {
      entries: entries.slice(0, ctx.maxEntries),
      truncatedBy: "entries",
    };
  };
  let newer: Revision | undefined;
  // The newest commit holds the schema of HEAD, which has its own warning.
  let announce = false;
  let loaded = 0;
  let step = await walk.next();
  while (step.done !== true) {
    // The oldest loaded revision only serves as the baseline of the next one.
    if (loaded >= MAX_LOADED_REVISIONS) {
      return { entries, truncatedBy: "loads" };
    }
    loaded += 1;
    const schema = await loadRevision(ctx, step.value.sha, announce);
    announce = true;
    if (schema !== undefined) {
      if (newer !== undefined) {
        keep(await buildEntry(ctx, newer, schema, { ...info, initial: false }));
      }
      newer = { commit: step.value, schema };
    }
    if (entries.length > ctx.maxEntries) {
      return capped();
    }
    step = await walk.next();
  }
  const end = step.value;
  if (newer !== undefined) {
    keep(await buildOldestEntry(ctx, newer, end, info));
  }
  if (entries.length > ctx.maxEntries) {
    return capped();
  }
  return { entries, truncatedBy: end.bounded ? "commits" : undefined };
};
