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
  ENOTDIR: "not a folder",
  EPERM: "permission denied",
};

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
  const verb = access === "read" ? "read it" : "write to it";
  return new Error(
    `The snapshot directory ${name} cannot be ${access}${reason}: check that it is a folder and that you have permission to ${verb}. If this is not your snapshot folder, correct "changelog.file".`,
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
