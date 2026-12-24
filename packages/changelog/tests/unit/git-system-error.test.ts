import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

import { generateChangelog } from "../../src/index";
import { loadSchemaFromDir } from "../../src/schema/loader";
import type * as Loader from "../../src/schema/loader";

vi.mock("../../src/schema/loader", async (importOriginal) => {
  const actual = await importOriginal<typeof Loader>();
  return { ...actual, loadSchemaFromDir: vi.fn(actual.loadSchemaFromDir) };
});

const git = (cwd: string, ...args: string[]): void => {
  execFileSync("git", args, { cwd });
};

describe("git source system errors", () => {
  let dir: string;
  let tmpDir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "gqlmd-system-"));
    tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-system-cache-"));
    git(dir, "init", "-q", "-b", "main");
    git(dir, "config", "user.email", "test@example.com");
    git(dir, "config", "user.name", "Test");
    await writeFile(join(dir, "schema.graphql"), "type Query { a: Int }\n");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "c1");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(tmpDir, { recursive: true, force: true });
  });

  test("stops on a wrapped system error without caching", async () => {
    const emfile = Object.assign(new Error("EMFILE"), { code: "EMFILE" });
    vi.mocked(loadSchemaFromDir).mockRejectedValueOnce(
      new AggregateError([emfile], "Failed to find any definitions"),
    );
    const run = async () => {
      return generateChangelog(
        {},
        buildSchema("type Query { a: Int }"),
        "schema.graphql",
        tmpDir,
        undefined,
        { cwd: dir },
      );
    };

    await expect(run()).rejects.toThrow("Failed to find any definitions");
    expect(
      (await readdir(join(tmpDir, "git-history-cache"))).filter((name) => {
        return name.startsWith("history-");
      }),
    ).toStrictEqual([]);
    expect(await run()).toHaveLength(1);
  });
});
