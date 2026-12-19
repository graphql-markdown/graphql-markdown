import type * as ChildProcess from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcess>();
  return { ...actual, execFile: vi.fn(actual.execFile) };
});

import { execFile } from "node:child_process";

import { ExecError, runGit, runGitBuffer } from "../../src/exec";

/** Default `maxBuffer` of the module (256 MiB), in MiB. */
const DEFAULT_MAX_BUFFER_MIB = 256;

describe("exec", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "changelog-exec-"));
  });

  afterEach(async () => {
    vi.mocked(execFile).mockClear();
    await rm(dir, { recursive: true, force: true });
  });

  test("runGit strips a single trailing newline, LF or CRLF", async () => {
    await runGit(dir, ["init", "-q"]);
    expect(await runGit(dir, ["rev-parse", "--is-inside-work-tree"])).toBe(
      "true",
    );
    expect(await runGit(dir, ["--version"])).toMatch(/^git version [^\n]+$/);
  });

  test("runGit rejects with an ExecError carrying the exit code and stderr", async () => {
    const error = await runGit(dir, ["rev-parse", "HEAD"]).catch(
      (error_: unknown) => {
        return error_;
      },
    );
    expect(error).toBeInstanceOf(ExecError);
    const execError = error as ExecError;
    expect(execError.name).toBe("ExecError");
    expect(execError.file).toBe("git");
    expect(execError.args).toEqual(["rev-parse", "HEAD"]);
    expect(execError.exitCode).toBeGreaterThan(0);
    expect(execError.code).toBeUndefined();
    expect(execError.stderr).toMatch(/not a git repository|unknown revision/);
    expect(execError.message).toMatch(/^git rev-parse HEAD failed: /);
  });

  test("masks absolute paths to basenames in the message but not in stderr", async () => {
    const missing = join(dir, "missing-dir");
    const error = (await runGit(dir, ["-C", missing, "status"]).catch(
      (error_: unknown) => {
        return error_;
      },
    )) as ExecError;
    expect(error.message).toContain("git -C missing-dir status failed:");
    expect(error.message).not.toContain(dir);
    expect(error.stderr).toContain(missing);
  });

  test("reports a spawn failure with its string code", async () => {
    await mkdir(join(dir, "sub"));
    const error = (await runGit(join(dir, "nope"), ["status"]).catch(
      (error_: unknown) => {
        return error_;
      },
    )) as ExecError;
    expect(error.code).toBe("ENOENT");
    expect(error.exitCode).toBeUndefined();
    expect(error.message).toMatch(/^git status failed: .+/);
    expect(error.message).not.toContain(dir);
  });

  test("runGitBuffer returns the raw stdout Buffer", async () => {
    const out = await runGitBuffer(dir, ["--version"]);
    expect(Buffer.isBuffer(out)).toBe(true);
    expect(out.toString("utf8")).toMatch(/^git version /);
  });

  test("explains a maxBuffer failure with the limit in MiB", async () => {
    vi.mocked(execFile).mockImplementationOnce(((
      _file: string,
      _args: string[],
      _options: unknown,
      callback: (error: Error, stdout: string, stderr: string) => void,
    ) => {
      callback(
        Object.assign(new Error("boom"), {
          code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER",
        }),
        "",
        "ignored stderr",
      );
    }) as never);
    const error = (await runGit(dir, ["log"]).catch((error_: unknown) => {
      return error_;
    })) as ExecError;
    expect(error.message).toBe(
      `git log failed: output exceeded the ${DEFAULT_MAX_BUFFER_MIB} MiB buffer limit (maxBuffer). Increase the limit or reduce the output size`,
    );
    expect(error.code).toBe("ERR_CHILD_PROCESS_STDIO_MAXBUFFER");
  });

  test("detects a maxBuffer failure from the error message alone", async () => {
    vi.mocked(execFile).mockImplementationOnce(((
      _file: string,
      _args: string[],
      _options: unknown,
      callback: (error: Error, stdout: string, stderr: string) => void,
    ) => {
      callback(new Error("stdout maxBuffer length exceeded"), "", "");
    }) as never);
    const error = (await runGit(dir, ["log"]).catch((error_: unknown) => {
      return error_;
    })) as ExecError;
    expect(error.message).toContain("MiB buffer limit (maxBuffer)");
  });

  test("falls back to the error message when stderr is empty", async () => {
    vi.mocked(execFile).mockImplementationOnce(((
      _file: string,
      _args: string[],
      _options: unknown,
      callback: (error: Error, stdout: string, stderr: string) => void,
    ) => {
      callback(new Error("spawn failure"), "", "");
    }) as never);
    const error = (await runGit(dir, ["log"]).catch((error_: unknown) => {
      return error_;
    })) as ExecError;
    expect(error.message).toBe("git log failed: spawn failure");
  });

  test("passes cwd and the default maxBuffer to execFile", async () => {
    await runGit(dir, ["--version"]);
    const options = vi.mocked(execFile).mock.calls[0]?.[2] as {
      cwd: string;
      maxBuffer: number;
      encoding: string;
    };
    expect(options).toEqual({
      cwd: dir,
      maxBuffer: DEFAULT_MAX_BUFFER_MIB * 1_048_576,
      encoding: "utf8",
    });
  });
});
