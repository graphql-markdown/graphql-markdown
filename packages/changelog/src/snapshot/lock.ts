/**
 * Update lock of a snapshot directory: serializes concurrent
 * `updateSnapshot` writers with an exclusively created lock file holding a
 * unique owner token. A lock left by a crashed process goes stale after
 * {@link STALE_LOCK_MS} and is taken over; a lock is only ever released by
 * its owner.
 *
 * @module
 */

import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

/** Name of the lock file serializing {@link updateSnapshot} writers. */
const UPDATE_LOCK_FILE_NAME = ".update.lock";

/**
 * Age in milliseconds (60 s) after which an update lock is considered stale
 * (left by a crashed process) and is replaced.
 */
const STALE_LOCK_MS: number = 60_000;

/**
 * Creates a unique lock token, so a holder can recognize its own lock file.
 *
 * @returns The token written into the lock file
 */
const createLockToken = (): string => {
  return `${process.pid}-${randomUUID()}`;
};

/**
 * Creates the lock file exclusively, holding the owner token.
 *
 * @param lockPath - The lock file path
 * @param token - The owner token
 * @returns A promise resolving to `true` when created, `false` when it exists
 */
const tryCreateLock = async (
  lockPath: string,
  token: string,
): Promise<boolean> => {
  try {
    await writeFile(lockPath, token, { flag: "wx" });
    return true;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return false;
    }
    throw error;
  }
};

/**
 * Tells whether the lock file is older than {@link STALE_LOCK_MS}. A lock
 * that vanished (stat fails) is not stale: the caller retries the creation.
 *
 * @param lockPath - The lock file path
 * @returns A promise resolving to `true` when the lock is stale
 */
const isLockStale = async (lockPath: string): Promise<boolean> => {
  try {
    const { mtimeMs } = await stat(lockPath);
    return Date.now() - mtimeMs > STALE_LOCK_MS;
  } catch {
    return false;
  }
};

/**
 * Takes over a stale lock by renaming it to a unique name: the rename
 * succeeds for only one contender, so a lock freshly created by another
 * updater is never removed by a slower one.
 *
 * @param lockPath - The lock file path
 * @param token - The owner token, reused for the unique stale name
 * @returns A promise resolving once the stale lock is moved away and removed
 */
const removeStaleLock = async (
  lockPath: string,
  token: string,
): Promise<void> => {
  const stalePath = `${lockPath}.stale-${token}`;
  try {
    await rename(lockPath, stalePath);
  } catch {
    // Another contender already moved it away.
    return;
  }
  await rm(stalePath, { force: true });
};

/**
 * Takes the update lock of a snapshot directory by creating
 * `<dir>/.update.lock` exclusively with a unique owner token. A lock older
 * than {@link STALE_LOCK_MS} is renamed away and the creation retried once.
 *
 * @param dir - The snapshot directory
 * @returns A promise resolving to the lock file path and the owner token
 * @throws Error if another update holds a fresh lock
 */
const acquireUpdateLock = async (
  dir: string,
): Promise<{ lockPath: string; token: string }> => {
  await mkdir(dir, { recursive: true });
  const lockPath = join(dir, UPDATE_LOCK_FILE_NAME);
  const token = createLockToken();
  if (await tryCreateLock(lockPath, token)) {
    return { lockPath, token };
  }
  if (await isLockStale(lockPath)) {
    await removeStaleLock(lockPath, token);
  }
  // Retry once: the lock was taken over, or it vanished between the calls.
  if (await tryCreateLock(lockPath, token)) {
    return { lockPath, token };
  }
  throw new Error(
    `Another changelog update is running (lock file "${UPDATE_LOCK_FILE_NAME}" in the snapshot directory). If no update is running, remove the lock file and retry.`,
  );
};

/**
 * Removes the lock file only when it still holds the owner token, so a lock
 * taken over by another updater is never deleted.
 *
 * @param lockPath - The lock file path
 * @param token - The owner token
 * @returns A promise resolving once released
 */
const releaseUpdateLock = async (
  lockPath: string,
  token: string,
): Promise<void> => {
  try {
    if ((await readFile(lockPath, "utf8")) === token) {
      await rm(lockPath, { force: true });
    }
  } catch {
    // The lock is gone already.
  }
};

/**
 * Runs a function while holding the update lock of a snapshot directory, so
 * concurrent updates are serialized. The lock age is refreshed before the
 * function runs, and the lock is released afterwards, even on failure.
 *
 * @param dir - The snapshot directory
 * @param fn - The function to run under the lock
 * @returns A promise resolving to the result of `fn`
 * @throws Error if another update holds a fresh lock
 */
export const withSnapshotLock = async <T>(
  dir: string,
  fn: () => Promise<T>,
): Promise<T> => {
  const { lockPath, token } = await acquireUpdateLock(dir);
  try {
    // Refresh the lock age at the start of the write phase.
    const now = new Date();
    await utimes(lockPath, now, now).catch(() => {
      return undefined;
    });
    return await fn();
  } finally {
    await releaseUpdateLock(lockPath, token);
  }
};
