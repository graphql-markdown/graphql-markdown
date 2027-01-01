import type {
  ChangelogConfig,
  ChangelogDiffModule,
  ChangelogEntry,
  ChangelogRuntimeOptions,
  GraphQLSchema,
} from "@graphql-markdown/types";

import { getGitHistory } from "../../src/index";

/** The entry cap the changelog passes by default. */
const DEFAULT_MAX_ENTRIES = 100;

/**
 * Gets the entries of `getGitHistory` from a changelog configuration, mapped
 * to its options the way `@graphql-markdown/changelog` does.
 */
export const gitEntries = async (
  config: ChangelogConfig,
  schema: GraphQLSchema,
  schemaLocation: unknown,
  tmpDir: string,
  diffModule?: ChangelogDiffModule | null,
  runtime: ChangelogRuntimeOptions = {},
): Promise<ChangelogEntry[]> => {
  const { entries } = await getGitHistory({
    schema,
    schemaLocation,
    tmpDir,
    since: config.since,
    labels: config.labels,
    compare: diffModule?.compareSchemas,
    compareModule: config.diff,
    cwd: runtime.cwd ?? process.cwd(),
    maxEntries: runtime.maxEntries ?? DEFAULT_MAX_ENTRIES,
    isDefaultTmpDir: runtime.isDefaultTmpDir,
  });
  return entries;
};
