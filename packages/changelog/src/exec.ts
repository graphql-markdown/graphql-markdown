/**
 * Process execution helpers for the changelog package.
 *
 * All git (and tar) commands go through {@link execFileAsync}, which uses
 * `execFile` without a shell: user-controlled values (refs, paths) are passed
 * as individual arguments and cannot inject shell syntax.
 *
 * @module
 */

import { execFile } from "node:child_process";
import { basename, isAbsolute } from "node:path";

/**
 * Default `maxBuffer` for process output: 256 MiB (268_435_456 bytes), so a
 * `git archive` of a large schema does not overflow the Node.js default
 * (1 MiB).
 */
const DEFAULT_MAX_BUFFER: number = 268_435_456;

/** Number of bytes in one MiB, for human-readable limit messages. */
const BYTES_PER_MIB: number = 1_048_576;

/**
 * Exit code git uses for fatal errors, including the expected "pathspec
 * matched no file at this revision" failure.
 */
const GIT_FATAL_EXIT_CODE: number = 128;

/**
 * Error thrown by {@link execFileAsync}, carrying the process stderr and exit
 * code so callers can distinguish expected failures (e.g. a pathspec matching
 * no file at a revision) from real ones.
 */
export class ExecError extends Error {
  /** The process stderr output, when any. */
  readonly stderr: string;
  /** The process exit code, when the process ran. */
  readonly exitCode: number | undefined;
  /**
   * The Node.js error code, when the failure is not an exit code (e.g.
   * `"ENOENT"` when the executable is missing, or
   * `"ERR_CHILD_PROCESS_STDIO_MAXBUFFER"` when the output limit was hit).
   */
  readonly code: string | undefined;
  /** The executed file (e.g. `git`). */
  readonly file: string;
  /** The argument vector. */
  readonly args: string[];

  public constructor(
    file: string,
    args: string[],
    message: string,
    stderr: string,
    exitCode: number | undefined,
    code: string | undefined = undefined,
  ) {
    super(message);
    this.name = "ExecError";
    this.file = file;
    this.args = args;
    this.stderr = stderr;
    this.exitCode = exitCode;
    this.code = code;
  }
}

/**
 * Replaces every occurrence of an absolute path in `text` with its basename,
 * so error messages never disclose full paths (same policy as the diff
 * package's logging: basenames only).
 *
 * @param text - The text to sanitize (stderr, error message)
 * @param paths - The paths whose occurrences must be masked (cwd, absolute
 *   arguments)
 * @returns The sanitized text
 */
const sanitizePaths = (text: string, paths: (string | undefined)[]): string => {
  let result = text;
  for (const path of paths) {
    if (path !== undefined && path.length > 0 && isAbsolute(path)) {
      result = result.split(path).join(basename(path));
    }
  }
  return result;
};

/**
 * Runs a process with `execFile` (no shell) and resolves with its stdout.
 *
 * Unlike `promisify(execFile)`, this wrapper keeps the callback form so
 * call-through mocks in tests keep working, and it attaches stderr to the
 * error for failure classification.
 *
 * @param file - The executable (e.g. `git`, `tar`)
 * @param args - The argument vector
 * @param options - `cwd` and `maxBuffer` overrides
 * @returns A promise resolving to `{ stdout, stderr }` (strings, or Buffers
 *   when `encoding: "buffer"` is passed)
 * @throws ExecError when the process exits with a non-zero code
 */
export const execFileAsync = async (
  file: string,
  args: string[],
  options: {
    cwd?: string;
    maxBuffer?: number;
    encoding?: "buffer" | "utf8";
  } = {},
): Promise<{ stdout: Buffer | string; stderr: Buffer | string }> => {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {
        cwd: options.cwd,
        maxBuffer: options.maxBuffer ?? DEFAULT_MAX_BUFFER,
        encoding: options.encoding ?? "utf8",
      },
      (error, stdout, stderr) => {
        if (error) {
          const stderrText =
            typeof stderr === "string" ? stderr : stderr.toString("utf8");
          const maxBuffer = options.maxBuffer ?? DEFAULT_MAX_BUFFER;
          const maxBufferExceeded =
            (error as NodeJS.ErrnoException).code ===
              "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ||
            /maxBuffer/i.test(error.message);
          // Absolute paths (the cwd, absolute arguments such as the temporary
          // archive file) are masked to basenames in the human-readable
          // message; the raw stderr stays available on the error for failure
          // classification.
          const detail = maxBufferExceeded
            ? `output exceeded the ${Math.round(maxBuffer / BYTES_PER_MIB)} MiB buffer limit (maxBuffer). Increase the limit or reduce the output size`
            : stderrText || error.message;
          const displayArgs = args.map((arg) => {
            return isAbsolute(arg) ? basename(arg) : arg;
          });
          reject(
            new ExecError(
              file,
              args,
              `${file} ${displayArgs.join(" ")} failed: ${sanitizePaths(detail, [options.cwd, ...args])}`,
              stderrText,
              typeof error.code === "number" ? error.code : undefined,
              typeof error.code === "string" ? error.code : undefined,
            ),
          );
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
};

/**
 * Runs a git command and resolves with its stdout (utf8, trimmed of the
 * trailing newline only — inner content is preserved).
 *
 * @param cwd - The directory to run git in
 * @param args - The git argument vector (without the `git` executable)
 * @returns A promise resolving to the stdout string
 * @throws ExecError when git exits with a non-zero code
 */
export const runGit = async (cwd: string, args: string[]): Promise<string> => {
  const { stdout } = await execFileAsync("git", args, { cwd });
  return stdout as string;
};

/**
 * Runs a git command and resolves with its raw stdout (Buffer), for
 * `git archive` tar output.
 *
 * @param cwd - The directory to run git in
 * @param args - The git argument vector (without the `git` executable)
 * @returns A promise resolving to the stdout Buffer
 * @throws ExecError when git exits with a non-zero code
 */
export const runGitBuffer = async (
  cwd: string,
  args: string[],
): Promise<Buffer> => {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    encoding: "buffer",
  });
  return stdout as Buffer;
};

/**
 * Checks whether an error is the expected "pathspec matched no file at this
 * revision" git failure, as opposed to a real error (not a repository,
 * corrupt object, ...). Git reports it on stderr with exit code 128.
 *
 * Both the exit code and the stderr message are required: the exit code
 * alone is generic (many fatal git errors exit 128), and the English stderr
 * message alone could match unrelated output. On localized systems the
 * message does not match, so the error is treated as real (thrown) rather
 * than misclassified — the safe direction.
 *
 * @param error - The error to classify
 * @returns `true` when the error is a pathspec mismatch
 */
export const isPathspecMismatch = (error: unknown): boolean => {
  return (
    error instanceof ExecError &&
    error.exitCode === GIT_FATAL_EXIT_CODE &&
    /did not match any files|pathspec '.+' did not match/.test(error.stderr)
  );
};
