import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { info: "info", warn: "warn" } };
});

vi.mock("../../src/git/limits", async (importOriginal) => {
  return { ...(await importOriginal<object>()), MAX_LOADED_REVISIONS: 3 };
});

import { log } from "@graphql-markdown/logger";

import { generateChangelog } from "../../src/index";

describe("bound on loaded revisions", () => {
  let dir: string;
  let tmpDir: string;

  const git = (...args: string[]): string => {
    return execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  };

  /** Commits a schema whose `Query` has one more field each time. */
  const run = async (count: number) => {
    const shas: string[] = [];
    let sdl = "";
    for (let size = 1; size <= count; size++) {
      const fields = Array.from({ length: size }, (_value, index) => {
        return `f${index}: Int`;
      });
      sdl = `type Query { ${fields.join(" ")} }\n`;
      await writeFile(join(dir, "schema.graphql"), sdl);
      git("add", ".");
      git("commit", "-qm", `c${size}`);
      shas.unshift(git("rev-parse", "HEAD"));
    }
    const entries = await generateChangelog(
      {},
      buildSchema(sdl),
      "schema.graphql",
      tmpDir,
      undefined,
      { cwd: dir },
    );
    return {
      shas,
      listed: entries.map(({ ref, initial }) => {
        return [ref, initial];
      }),
    };
  };

  const warnings = () => {
    return vi.mocked(log).mock.calls.filter(([, level]) => {
      return level === "warn";
    });
  };

  beforeEach(async () => {
    vi.mocked(log).mockClear();
    dir = await mkdtemp(join(tmpdir(), "gqlmd-bound-"));
    tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-bound-cache-"));
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "commit.gpgsign", "false");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(tmpDir, { recursive: true, force: true });
  });

  test("keeps the entries found, none marked initial, with one warning", async () => {
    const { shas, listed } = await run(5);

    expect(listed).toStrictEqual([
      [shas[0], undefined],
      [shas[1], undefined],
    ]);
    expect(warnings()).toStrictEqual([
      [expect.stringContaining("newest 3 commits"), "warn"],
    ]);
  });

  test("lists the whole history when the start is reached at the bound", async () => {
    const { shas, listed } = await run(3);

    expect(listed).toStrictEqual([
      [shas[0], undefined],
      [shas[1], undefined],
      [shas[2], true],
    ]);
    expect(warnings()).toStrictEqual([]);
  });
});
