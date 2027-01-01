import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { info: "info", warn: "warn" } };
});

import { compareSchemas } from "@graphql-markdown/diff";
import type { DiffMethodConfig } from "@graphql-markdown/types";

import { getGitHistory } from "../../src/index";

const FIRST_SDL = "type Query { a: Int }";

const SECOND_SDL = "type Query { a: Int b: Int }";

const MODULE: DiffMethodConfig = {
  module: "first-diff",
  method: "SCHEMA-DIFF",
  options: { rules: ["a"] },
};

describe("getGitHistory options", () => {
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

  const history = async (
    compare?: typeof compareSchemas,
    compareModule?: DiffMethodConfig,
  ) => {
    return getGitHistory({
      schema: buildSchema(SECOND_SDL),
      schemaLocation: "schema.graphql",
      cwd: dir,
      tmpDir,
      maxEntries: 10,
      compare,
      compareModule,
    });
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "git-diff-options-"));
    tmpDir = await mkdtemp(join(tmpdir(), "git-diff-options-cache-"));
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    await commit(FIRST_SDL);
    await commit(SECOND_SDL);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(tmpDir, { recursive: true, force: true });
  });

  test.each([
    ["module", { ...MODULE, module: "second-diff" }],
    ["method", { ...MODULE, method: "OTHER" }],
    ["options", { ...MODULE, options: { rules: ["b"] } }],
  ])("misses the cache with another compareModule %s", async (_name, other) => {
    const compare = vi.fn(compareSchemas);
    await history(compare, MODULE);
    compare.mockClear();

    // A hit only compares HEAD with the working tree.
    await history(compare, MODULE);
    expect(compare).toHaveBeenCalledTimes(1);
    compare.mockClear();

    await history(compare, other);
    expect(compare.mock.calls.length).toBeGreaterThan(1);
    expect(compare).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      other.options,
    );
  });

  const historyFiles = async (): Promise<string[]> => {
    const files = await readdir(join(tmpDir, "git-history-cache"));
    return files.filter((file) => {
      return file.startsWith("history-");
    });
  };

  test("never caches a compare without compareModule", async () => {
    const defaults = await history();
    const cached = await historyFiles();
    const changes = await compareSchemas(
      buildSchema(FIRST_SDL),
      buildSchema(SECOND_SDL),
    );
    const custom = changes.map((change) => {
      return { ...change, message: "custom" };
    });
    const compare = vi.fn<typeof compareSchemas>().mockResolvedValue(custom);

    const { entries } = await history(compare);

    // The committed revisions and HEAD against the working tree.
    expect(compare.mock.calls.length).toBeGreaterThan(1);
    expect(entries[0]?.changes).toStrictEqual(custom);
    await expect(historyFiles()).resolves.toStrictEqual(cached);
    // toEqual: the cache drops the undefined properties of the changes.
    expect((await history()).entries).toEqual(defaults.entries);
  });

  test("compares with @graphql-markdown/diff without compare", async () => {
    const { entries } = await history();

    expect(entries[0]?.changes).toStrictEqual(
      await compareSchemas(buildSchema(FIRST_SDL), buildSchema(SECOND_SDL)),
    );
  });
});
