/**
 * Update lock of a snapshot directory: serializes concurrent
 * `updateSnapshot` writers with an exclusively created lock file holding a
 * unique owner token, refreshed while the update runs. A lock left by a crashed
 * process goes stale after {@link STALE_LOCK_MS} and is taken over; a lock is only ever released by
 * its owner. A symbolic link is never a lock of ours: it is taken over at once.
 *
 * @module
 */

import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

import { describeFailure, nothingWritten, snapshotDirError } from "./errors.ts";

/** Name of the lock file serializing {@link updateSnapshot} writers. */
const UPDATE_LOCK_FILE_NAME = ".update.lock";

/**
 * Age in milliseconds (60 s) after which an update lock is considered stale
 * (left by a crashed process) and is replaced.
 */
const STALE_LOCK_MS: number = 60_000;

/**
 * Interval in milliseconds (10 s) at which a holder refreshes its lock, well
 * under {@link STALE_LOCK_MS} so that a running update never looks stale.
 */
const LOCK_REFRESH_MS: number = 10_000;

/** Milliseconds in a second, to report durations in seconds. */
const MS_PER_SECOND = 1000;

/**
 * Suffix, followed by an index, of the files claiming the takeover of a stale
 * lock.
 */
const TAKEOVER_CLAIM_SUFFIX = ".takeover-";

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
 * Tells whether the lock file is older than {@link STALE_LOCK_MS}, or is a
 * symbolic link: a link (a committed one, for example) is never written by an
 * update, and it is not followed, so removing it leaves its target alone. A
 * lock that vanished (lstat fails) is not stale: the caller retries the
 * creation.
 *
 * @param lockPath - The lock file path
 * @returns A promise resolving to `true` when the lock is stale
 */
const isLockStale = async (lockPath: string): Promise<boolean> => {
  try {
    const stats = await lstat(lockPath);
    return stats.isSymbolicLink() || Date.now() - stats.mtimeMs > STALE_LOCK_MS;
  } catch {
    return false;
  }
};

/**
 * Builds the error reported when the lock cannot be taken.
 *
 * @param cause - The filesystem error that prevented removing a stale lock
 * @returns The error, naming the lock file
 */
const createLockedError = (cause?: Error): Error => {
  const message = cause
    ? `The lock file "${UPDATE_LOCK_FILE_NAME}" left by an interrupted changelog update could not be removed: delete it and retry. Cause: ${describeFailure(cause) ?? cause.message}`
    : `Another changelog update is running (lock file "${UPDATE_LOCK_FILE_NAME}" in the snapshot directory). If no update is running, a previous one was interrupted: retry in ${STALE_LOCK_MS / MS_PER_SECOND} seconds.`;
  return new Error(message, { cause });
};

/**
 * Removes a claim file, ignoring failures: a leftover claim goes stale, is
 * skipped by takeovers and is removed by a later update.
 *
 * @param claimPath - The claim file path
 * @returns A promise resolving once removed, or when removal failed
 */
const removeClaim = async (claimPath: string): Promise<void> => {
  await rm(claimPath, { force: true }).catch(() => {
    return undefined;
  });
};

/**
 * Takes over a stale lock. Only the holder of a takeover claim may remove a
 * lock, and it checks that the lock is still stale once it holds the claim, so
 * a contender acting on an outdated check leaves a fresh lock alone. This
 * assumes that no process stalls for more than {@link STALE_LOCK_MS} during a
 * takeover or an update: a suspended process (laptop sleep, for example), or a
 * blocked event loop, since the refresh does not run during a synchronous step.
 * Its claim or lock then looks abandoned, and two updates may run at once.
 *
 * A claim is an exclusively created file `<lock>.takeover-<n>`. A claim left
 * by a crashed process goes stale like the lock and is not removed to be
 * reused (that would race the same way): the next index is claimed instead.
 *
 * @param lockPath - The lock file path
 * @param token - The owner token
 * @returns A promise resolving to `true` when the lock is now held, `false`
 *   when another updater holds the lock or is taking it over
 * @throws Error if the stale lock cannot be removed
 */
const takeOverStaleLock = async (
  lockPath: string,
  token: string,
): Promise<boolean> => {
  let index = 0;
  let claim = `${lockPath}${TAKEOVER_CLAIM_SUFFIX}${index}`;
  while (!(await tryCreateLock(claim, token))) {
    if (!(await isLockStale(claim))) {
      return false;
    }
    index += 1;
    claim = `${lockPath}${TAKEOVER_CLAIM_SUFFIX}${index}`;
  }
  try {
    if (await isLockStale(lockPath)) {
      await rm(lockPath, { force: true }).catch((error: unknown) => {
        throw createLockedError(error as Error);
      });
    }
    return await tryCreateLock(lockPath, token);
  } finally {
    await removeClaim(claim);
  }
};

/**
 * Removes the stale claim files left by crashed takeovers, so none stay in a
 * snapshot folder that gets committed. Only called while holding the lock: a
 * contender claiming a freed index finds the lock fresh and gives up.
 *
 * @param dir - The snapshot directory
 * @returns A promise resolving once the stale claims are removed
 */
const removeStaleClaims = async (dir: string): Promise<void> => {
  const prefix = `${UPDATE_LOCK_FILE_NAME}${TAKEOVER_CLAIM_SUFFIX}`;
  const names = await readdir(dir).catch(() => {
    return [];
  });
  await Promise.all(
    names
      .filter((name) => {
        return name.startsWith(prefix);
      })
      .map(async (name) => {
        const claim = join(dir, name);
        if (await isLockStale(claim)) {
          await removeClaim(claim);
        }
      }),
  );
};

/**
 * Takes the update lock of a snapshot directory by creating
 * `<dir>/.update.lock` exclusively with a unique owner token. A lock older
 * than {@link STALE_LOCK_MS} is taken over, see {@link takeOverStaleLock}.
 *
 * @param dir - The snapshot directory
 * @returns A promise resolving to the lock file path and the owner token
 * @throws Error if another update holds a fresh lock, or a stale one cannot be
 *   removed
 */
const acquireUpdateLock = async (
  dir: string,
): Promise<{ lockPath: string; token: string }> => {
  const unwritable = (error: unknown): never => {
    // Errors without a code are the ones of the lock itself.
    throw describeFailure(error) === undefined
      ? error
      : nothingWritten(snapshotDirError(dir, "written", error));
  };
  await mkdir(dir, { recursive: true }).catch(unwritable);
  const lockPath = join(dir, UPDATE_LOCK_FILE_NAME);
  const token = createLockToken();
  if (!(await tryCreateLock(lockPath, token).catch(unwritable))) {
    // Without a stale lock, retry once: it may have vanished between the calls.
    const isAcquired = (await isLockStale(lockPath))
      ? await takeOverStaleLock(lockPath, token).catch(unwritable)
      : await tryCreateLock(lockPath, token).catch(unwritable);
    if (!isAcquired) {
      throw createLockedError();
    }
  }
  await removeStaleClaims(dir);
  return { lockPath, token };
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
 * Refreshes the lock age, only while the lock still holds the owner token.
 *
 * @param lockPath - The lock file path
 * @param token - The owner token
 * @returns A promise resolving once refreshed, or when the lock is not ours
 */
const refreshUpdateLock = async (
  lockPath: string,
  token: string,
): Promise<void> => {
  try {
    if ((await readFile(lockPath, "utf8")) === token) {
      const now = new Date();
      await utimes(lockPath, now, now);
    }
  } catch {
    // The lock is gone: there is nothing to refresh.
  }
};

/**
 * Runs a function while holding the update lock of a snapshot directory, so
 * concurrent updates are serialized. The lock age is refreshed every
 * {@link LOCK_REFRESH_MS} while the function runs, and the lock is released
 * afterwards, even on failure.
 *
 * @param dir - The snapshot directory
 * @param fn - The function to run under the lock
 * @returns A promise resolving to the result of `fn`
 * @throws Error if another update holds a fresh lock, or a stale one cannot be
 *   removed
 */
export const withSnapshotLock = async <T>(
  dir: string,
  fn: () => Promise<T>,
): Promise<T> => {
  const { lockPath, token } = await acquireUpdateLock(dir);
  const refresh = setInterval(() => {
    void refreshUpdateLock(lockPath, token);
  }, LOCK_REFRESH_MS);
  refresh.unref();
  try {
    return await fn();
  } finally {
    clearInterval(refresh);
    await releaseUpdateLock(lockPath, token);
  }
};
