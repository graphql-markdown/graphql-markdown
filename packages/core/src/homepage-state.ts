/**
 * Content of the custom homepage, as an input of the decision to skip a
 * generation: the diff modules only compare the schema.
 *
 * @module homepage-state
 */
import { createHash } from "node:crypto";
import { join } from "node:path";

import { log, LogLevel } from "@graphql-markdown/logger";
import type { Maybe } from "@graphql-markdown/types";
import {
  ensureSafeDir,
  getOutputDirId,
  readFile,
  writeFileAtomically,
} from "@graphql-markdown/utils";

/** Start of the name of the files of `tmpDir` holding a homepage hash. */
const HOMEPAGE_HASH_PREFIX = ".homepage-" as const;

/** Where the homepage hash of an output folder is recorded. */
export interface HomepageRecord {
  /** Output folder: each one has its own record, `tmpDir` may be shared. */
  outputDir: string;
  /** Folder of the record. */
  tmpDir: string;
  /** Whether `tmpDir` is the default folder. */
  isDefaultTmpDir?: boolean;
}

const recordName = (outputDir: string): string => {
  return `${HOMEPAGE_HASH_PREFIX}${getOutputDirId(outputDir)}`;
};

/**
 * Hashes the content of the homepage file.
 *
 * @param homepageLocation - The `homepage` of the built configuration.
 * @returns The hash; `undefined` for the built-in template, a disabled
 *   homepage, or a file that cannot be read.
 *
 * @internal
 */
export const hashHomepage = async (
  homepageLocation: Maybe<string | symbol>,
): Promise<string | undefined> => {
  if (typeof homepageLocation !== "string") return undefined;
  try {
    const content = await readFile(homepageLocation);
    return createHash("sha256").update(content).digest("hex");
  } catch {
    return undefined;
  }
};

const isUsableDir = async ({
  outputDir,
  tmpDir,
  isDefaultTmpDir = false,
}: HomepageRecord): Promise<boolean> => {
  const { safety } = await ensureSafeDir(tmpDir, isDefaultTmpDir, {
    referenceFiles: [recordName(outputDir)],
  });
  return safety !== "unsafe";
};

/**
 * Tells whether the homepage differs from the one of the last generation. A
 * missing record, as left by earlier releases, counts as a difference.
 *
 * @param hash - Hash of the current homepage, see {@link hashHomepage}.
 * @param record - Where the last one was recorded.
 * @returns `false` without a hash.
 *
 * @internal
 */
export const hasHomepageChanged = async (
  hash: string | undefined,
  record: HomepageRecord,
): Promise<boolean> => {
  if (hash === undefined) return false;
  if (!(await isUsableDir(record))) return true;
  try {
    const file = join(record.tmpDir, recordName(record.outputDir));
    return (await readFile(file, "utf8")) !== hash;
  } catch {
    return true;
  }
};

/**
 * Records the homepage of a completed generation. A failure only warns: the
 * next run then generates again.
 *
 * @param hash - Hash of the generated homepage; nothing is recorded without it.
 * @param record - Where to record it.
 *
 * @internal
 */
export const saveHomepageHash = async (
  hash: string | undefined,
  record: HomepageRecord,
): Promise<void> => {
  if (hash === undefined) return;
  try {
    if (!(await isUsableDir(record))) return;
    const file = join(record.tmpDir, recordName(record.outputDir));
    await writeFileAtomically(file, hash);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    log(`The homepage hash was not saved: ${reason}`, LogLevel.warn);
  }
};
