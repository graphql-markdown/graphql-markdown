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
  readFile,
  writeFileAtomically,
} from "@graphql-markdown/utils";

/**
 * File of `tmpDir` holding the hash of the homepage of the last generation.
 *
 * @internal
 */
export const HOMEPAGE_HASH_FILE = ".homepage" as const;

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

const isUsableDir = async (
  tmpDir: string,
  isDefaultTmpDir: boolean,
): Promise<boolean> => {
  const { safety } = await ensureSafeDir(tmpDir, isDefaultTmpDir, {
    referenceFiles: [HOMEPAGE_HASH_FILE],
  });
  return safety !== "unsafe";
};

/**
 * Tells whether the homepage differs from the one of the last generation. A
 * missing record, as left by earlier releases, counts as a difference.
 *
 * @param hash - Hash of the current homepage, see {@link hashHomepage}.
 * @param tmpDir - Folder of the record.
 * @param isDefaultTmpDir - Whether `tmpDir` is the default folder.
 * @returns `false` without a hash.
 *
 * @internal
 */
export const hasHomepageChanged = async (
  hash: string | undefined,
  tmpDir: string,
  isDefaultTmpDir: boolean = false,
): Promise<boolean> => {
  if (hash === undefined) return false;
  if (!(await isUsableDir(tmpDir, isDefaultTmpDir))) return true;
  try {
    const stored = await readFile(join(tmpDir, HOMEPAGE_HASH_FILE), "utf8");
    return stored !== hash;
  } catch {
    return true;
  }
};

/**
 * Records the homepage of a completed generation. A failure only warns: the
 * next run then generates again.
 *
 * @param hash - Hash of the generated homepage; nothing is recorded without it.
 * @param tmpDir - Folder of the record.
 * @param isDefaultTmpDir - Whether `tmpDir` is the default folder.
 *
 * @internal
 */
export const saveHomepageHash = async (
  hash: string | undefined,
  tmpDir: string,
  isDefaultTmpDir: boolean = false,
): Promise<void> => {
  if (hash === undefined) return;
  try {
    if (!(await isUsableDir(tmpDir, isDefaultTmpDir))) return;
    await writeFileAtomically(join(tmpDir, HOMEPAGE_HASH_FILE), hash);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    log(`The homepage hash was not saved: ${reason}`, LogLevel.warn);
  }
};
