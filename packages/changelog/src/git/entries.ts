/**
 * Builds the committed history entries of the git source, newest first.
 *
 * @module
 */

import type { GraphQLSchema } from "@graphql-markdown/types";

import { walkSchemaCommits } from "./log.ts";
import { loadRevision } from "./revision.ts";
import { computeLabel, listTagsByCommit } from "./tags.ts";
import { emptySchema } from "../schema/loader.ts";
import type { ChangelogEntry, GitCommit, GitContext } from "../types.ts";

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
  /** `"entries"` for the entry cap, `"commits"` for the walk bound. */
  truncatedBy: "commits" | "entries" | undefined;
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
 * Builds the entry of the oldest valid revision: it is compared with the
 * schema where the walk stopped, or with an empty schema at the start of the
 * history. When the schema where the walk stopped is invalid, the oldest
 * valid revision is the baseline and gets no entry.
 *
 * @param ctx - The git context
 * @param oldest - The oldest valid revision
 * @param baselineSha - Where the walk stopped, if before the history start
 * @param info - The tags
 * @returns A promise resolving to the entry, or `undefined` when not listed
 */
const buildOldestEntry = async (
  ctx: GitContext,
  oldest: Revision,
  baselineSha: string | undefined,
  info: TagInfo,
): Promise<ChangelogEntry | undefined> => {
  if (baselineSha === undefined) {
    return buildEntry(ctx, oldest, emptySchema(), { ...info, initial: true });
  }
  const baseline = await loadRevision(ctx, baselineSha);
  return baseline === undefined
    ? undefined
    : buildEntry(ctx, oldest, baseline, { ...info, initial: false });
};

/**
 * Walks the history newest first and builds an entry for each revision,
 * compared with the previous valid one, until `maxEntries` entries are built
 * and an older one exists. Only two schemas are held in memory at a time.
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
    tagsByCommit: await listTagsByCommit(ctx.repoRoot),
  };
  const walk = walkSchemaCommits(ctx.repoRoot, ctx.matcher, ctx.sinceSha);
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
  let step = await walk.next();
  while (step.done !== true) {
    const schema = await loadRevision(ctx, step.value.sha);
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
  const { baselineSha, bounded } = step.value;
  if (newer !== undefined) {
    keep(await buildOldestEntry(ctx, newer, baselineSha, info));
  }
  if (entries.length > ctx.maxEntries) {
    return capped();
  }
  return { entries, truncatedBy: bounded ? "commits" : undefined };
};
