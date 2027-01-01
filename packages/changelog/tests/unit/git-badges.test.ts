import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { info: "info", warn: "warn" } };
});

import { selectBadgedEntries } from "../../src/badges";
import { generateChangelogResult } from "../../src/index";

describe("badges of the git source", () => {
  let dir: string;
  let tmpDir: string;

  const git = (...args: string[]): string => {
    return execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  };

  const commit = async (sdl: string): Promise<void> => {
    await writeFile(join(dir, "schema.graphql"), `${sdl}\n`);
    git("add", ".");
    git("commit", "-qm", sdl);
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "changelog-badges-"));
    tmpDir = await mkdtemp(join(tmpdir(), "changelog-badges-cache-"));
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(tmpDir, { recursive: true, force: true });
  });

  test("gives no badge to a release tagged on a merged branch commit", async () => {
    await commit("type Query { a: Int }");
    git("switch", "-qc", "feature");
    await commit("type Query { a: Int b: Int }");
    git("tag", "v1.0.0");
    git("switch", "-q", "main");
    git("merge", "-q", "--no-ff", "-m", "merge", "feature");

    const { entries, latestRelease } = await generateChangelogResult(
      {},
      buildSchema("type Query { a: Int b: Int }"),
      "schema.graphql",
      tmpDir,
      undefined,
      { cwd: dir },
    );

    expect(latestRelease).toBe("v1.0.0");
    expect(
      selectBadgedEntries(entries, { latest: "release", latestRelease }),
    ).toStrictEqual([]);
  });
});
