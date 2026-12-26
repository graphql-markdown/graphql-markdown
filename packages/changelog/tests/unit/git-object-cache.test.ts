import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

/** The cache and path passed to each isomorphic-git read, by function name. */
const reads = vi.hoisted(() => {
  return [] as { name: string; cache: unknown; filepath?: string }[];
});

vi.mock("isomorphic-git", async (importOriginal) => {
  const actual = await importOriginal<{ default: Record<string, unknown> }>();
  // Every function of isomorphic-git used here that accepts a cache.
  const names = [
    "expandOid",
    "log",
    "readBlob",
    "readCommit",
    "readTag",
    "readTree",
  ];
  const spies = Object.fromEntries(
    names.map((name) => {
      const read = actual.default[name] as (args: {
        cache?: unknown;
        filepath?: string;
      }) => unknown;
      return [
        name,
        (args: { cache?: unknown; filepath?: string }) => {
          reads.push({ name, cache: args.cache, filepath: args.filepath });
          return read(args);
        },
      ];
    }),
  );
  return { ...actual, default: { ...actual.default, ...spies } };
});

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { info: "info", warn: "warn" } };
});

import { generateChangelog } from "../../src/index";

/**
 * A file name that can be read as a pattern, so that a run asks whether the
 * file exists at each revision.
 */
const SCHEMA_FILE = "schema[1].graphql";

describe("git object cache", () => {
  let dir: string;
  let tmpDirs: string[];

  const git = (...args: string[]): string => {
    return execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  };

  const commit = async (sdl: string): Promise<void> => {
    await writeFile(join(dir, SCHEMA_FILE), sdl);
    git("add", ".");
    git("commit", "-qm", "schema");
  };

  /** Runs the changelog without a history cache, and returns its reads. */
  const run = async (since: string) => {
    reads.length = 0;
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-object-cache-"));
    tmpDirs.push(tmpDir);
    const entries = await generateChangelog(
      { since },
      buildSchema("type Query { a: Int b: Int c: Int d: Int }"),
      SCHEMA_FILE,
      tmpDir,
      undefined,
      { cwd: dir },
    );
    return {
      entries: entries.map(({ ref, label, release, changes }) => {
        return { ref, label, release, changes };
      }),
      reads: [...reads],
    };
  };

  beforeEach(async () => {
    tmpDirs = [];
    dir = await mkdtemp(join(tmpdir(), "gqlmd-object-repo-"));
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "commit.gpgsign", "false");
    git("config", "tag.gpgsign", "false");
    await commit("type Query { a: Int }\n");
    await commit("type Query { a: Int b: Int }\n");
    git("tag", "-a", "-m", "v1", "v1.0.0");
    await commit("type Query { a: Int b: Int c: Int }\n");
    git("gc", "-q");
  });

  afterEach(async () => {
    for (const path of [dir, ...tmpDirs]) {
      await rm(path, { recursive: true, force: true });
    }
  });

  test("gives one cache to every read of a run, and a new one to the next", async () => {
    // An abbreviated sha, so that `since` goes through `expandOid`.
    const since = git("rev-parse", "--short", "HEAD~2");

    const first = await run(since);
    const second = await run(since);

    const caches = [first, second].map((result) => {
      return new Set(
        result.reads.map(({ cache }) => {
          return cache;
        }),
      );
    });
    expect(
      [
        ...new Set(
          first.reads.map(({ name }) => {
            return name;
          }),
        ),
      ].sort(),
    ).toStrictEqual([
      "expandOid",
      "log",
      "readBlob",
      "readCommit",
      "readTag",
      "readTree",
    ]);
    // Only the file existence check reads a blob by its path.
    expect(
      first.reads.map(({ filepath }) => {
        return filepath;
      }),
    ).toContain(SCHEMA_FILE);
    expect(caches[0]?.size).toBe(1);
    expect(caches[1]?.size).toBe(1);
    const [firstCache] = caches[0] ?? [];
    const [secondCache] = caches[1] ?? [];
    expect(firstCache).toBeTypeOf("object");
    expect(secondCache).not.toBe(firstCache);
    expect(second.entries).toStrictEqual(first.entries);
    expect(
      first.entries.map(({ label }) => {
        return label;
      }),
    ).toStrictEqual(["Unreleased", expect.any(String), "v1.0.0"]);
  });
});
