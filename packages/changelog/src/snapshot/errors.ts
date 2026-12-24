/**
 * Messages for the filesystem failures of a snapshot directory. They never
 * carry the message of Node.js, which shows absolute paths.
 *
 * @module
 */

import { relative } from "node:path";

/** Plain words for the usual error codes; other codes are shown alone. */
const PLAIN_REASONS: Readonly<Partial<Record<string, string>>> = {
  EACCES: "permission denied",
  ELOOP: "link loop",
  ENOENT: "missing, or a broken link",
  ENOSPC: "disk full",
  ENOTDIR: "not a folder",
  EPERM: "permission denied",
};

/** Codes of a folder which restoring it, or its permissions, repairs. */
const RESTORABLE_CODES: ReadonlySet<string> = new Set([
  "EACCES",
  "ELOOP",
  "ENOENT",
  "ENOTDIR",
  "EPERM",
]);

/**
 * Describes a filesystem failure.
 *
 * @param error - The caught value
 * @returns The reason and the error code, or `undefined` without a code
 */
export const describeFailure = (error: unknown): string | undefined => {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === undefined) {
    return undefined;
  }
  const reason = PLAIN_REASONS[code];
  return reason === undefined ? code : `${reason}, ${code}`;
};

/**
 * Builds the error of a snapshot directory which cannot be used. It never
 * advises another `changelog.file`, which would start the history again.
 *
 * @param dir - The snapshot directory
 * @param access - What cannot be done with the directory
 * @param cause - The filesystem error
 * @param cwd - The directory the name is relative to
 * @returns The error, naming the directory relative to `cwd`
 */
export const snapshotDirError = (
  dir: string,
  access: "read" | "written",
  cause: unknown,
  cwd: string = process.cwd(),
): Error => {
  const name = JSON.stringify(relative(cwd, dir) || ".");
  const failure = describeFailure(cause);
  const reason = failure === undefined ? "" : ` (${failure})`;
  const { code } = cause as NodeJS.ErrnoException;
  const advice = RESTORABLE_CODES.has(code!)
    ? " Restore the permissions, or put the folder back from version control, with its files."
    : "";
  return new Error(
    `The snapshot directory ${name} cannot be ${access}${reason}.${advice}`,
    { cause },
  );
};

/** An entry file which could not be opened or read. */
export interface UnopenedEntry {
  /** The file name, without directory. */
  fileName: string;
  /** The filesystem error. */
  cause: Error;
}

/**
 * Builds the error of a history of which no entry can be used and one could
 * not be opened, so what it holds is unknown.
 *
 * @param entry - The entry which could not be opened
 * @returns The error, naming the entry file
 */
export const unknownHistoryError = ({
  fileName,
  cause,
}: UnopenedEntry): Error => {
  return new Error(
    `The snapshot entry "${fileName}" cannot be read (${describeFailure(cause)}), and no other entry can be used, so the history is unknown. Restore the permissions of the snapshot folder and its entry files, or put them back from version control.`,
    { cause },
  );
};

/**
 * Adds to the error of an update that it changed nothing.
 *
 * @param error - The failure
 * @returns The same failure, saying so
 */
export const nothingWritten = (error: Error): Error => {
  return new Error(`${error.message} Nothing was written.`, {
    cause: error.cause,
  });
};
