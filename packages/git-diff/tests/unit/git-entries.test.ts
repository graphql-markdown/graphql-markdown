import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadSchema } from "@graphql-tools/load";
import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";

// Spy on isomorphic-git's log() to count history walks (cache hit/miss
// assertions). The fixture setup uses execFileSync (not spied).
vi.mock("isomorphic-git", async (importOriginal) => {
  const actual = await importOriginal<typeof IsomorphicGit>();
  const logSpy = vi.fn(actual.log);
  return {
    ...actual,
    log: logSpy,
    default: { ...actual.default, log: logSpy },
  };
});

vi.mock("@graphql-markdown/logger", () => {
  return {
    log: vi.fn(),
    LogLevel: {
      debug: "debug",
      error: "error",
      info: "info",
      log: "log",
      success: "success",
      warn: "warn",
    },
  };
});

import type * as IsomorphicGit from "isomorphic-git";
import { log as gitLog } from "isomorphic-git";

import { log } from "@graphql-markdown/logger";

import { gitEntries } from "../helpers/git-entries";
import type { ChangelogEntry } from "../../src/types";

const gitLogMock = vi.mocked(gitLog);
const logMock = vi.mocked(log);

/**
 * Runs a git command synchronously (fixture setup only; not spied).
 *
 * @param cwd - The repository directory
 * @param args - The git arguments
 * @returns The trimmed stdout
 */
const git = (cwd: string, ...args: string[]): string => {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
};

/** A temp repo fixture: 3 commits touching schema.graphql, tag v1.0.0 on c2. */
interface RepoFixture {
  dir: string;
  sha1: string;
  sha2: string;
  sha3: string;
}

/**
 * Creates the 3-commit temp repo fixture. c1 adds field `a`, c2 adds field
 * `b` (tagged `v1.0.0`), c3 removes field `a` (a breaking change).
 *
 * @returns The fixture (realpath'd dir — macOS tmpdir is a symlink — and shas)
 */
const createRepo = async (): Promise<RepoFixture> => {
  const dir = await realpath(
    await mkdtemp(join(tmpdir(), "gqlmd-changelog-test-")),
  );
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test");

  await writeFile(join(dir, "schema.graphql"), "type Query { a: String }\n");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "c1");
  const sha1 = git(dir, "rev-parse", "HEAD");

  await writeFile(
    join(dir, "schema.graphql"),
    "type Query { a: String, b: Int }\n",
  );
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "c2");
  git(dir, "tag", "v1.0.0");
  const sha2 = git(dir, "rev-parse", "HEAD");

  await writeFile(join(dir, "schema.graphql"), "type Query { b: Int }\n");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "c3");
  const sha3 = git(dir, "rev-parse", "HEAD");

  return { dir, sha1, sha2, sha3 };
};

/**
 * Loads the working-tree schema of a fixture repo.
 *
 * @param dir - The repo directory
 * @returns A promise resolving to the loaded schema
 */
const loadCurrentSchema = async (dir: string) => {
  return loadSchema(join(dir, "schema.graphql"), {
    loaders: [new GraphQLFileLoader()],
  });
};

/**
 * Counts the spied `git log` invocations (history walks) since the last
 * mock clear.
 *
 * @returns The number of `git log` calls
 */
const countGitLogCalls = (): number => {
  return gitLogMock.mock.calls.length;
};

/**
 * Reads the single history cache file written under a tmpDir.
 *
 * @param tmpDir - The tool cache directory
 * @returns A promise resolving to the parsed cache file
 */
const readCacheFile = async (
  tmpDir: string,
): Promise<{ entries: ChangelogEntry[] }> => {
  const cacheDir = join(tmpDir, "git-history-cache");
  const names = (await readdir(cacheDir)).filter((name) => {
    return name.startsWith("history-") && name.endsWith(".json");
  });
  expect(names).toHaveLength(1);
  return JSON.parse(
    await readFile(join(cacheDir, names[0] as string), "utf8"),
  ) as { entries: ChangelogEntry[] };
};

describe("git entries", () => {
  let cleanup: string[] = [];

  afterEach(async () => {
    vi.clearAllMocks();
    await Promise.all(
      cleanup.map(async (dir) => {
        return rm(dir, { recursive: true, force: true });
      }),
    );
    cleanup = [];
  });

  test("labels: 'dates' ignores tags", async () => {
    expect.assertions(2);
    const repo = await createRepo();
    cleanup.push(repo.dir);
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
    cleanup.push(tmpDir);

    const entries = await gitEntries(
      { labels: "dates" },
      await loadCurrentSchema(repo.dir),
      ["schema.graphql"],
      tmpDir,
      undefined,
      { cwd: repo.dir },
    );

    expect(entries).toHaveLength(3);
    expect(entries[1]?.label).toBe(entries[1]?.date.slice(0, 10));
  });

  test("rejects an invalid since ref and a date", async () => {
    expect.assertions(2);
    const repo = await createRepo();
    cleanup.push(repo.dir);
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
    cleanup.push(tmpDir);
    const schema = await loadCurrentSchema(repo.dir);

    await expect(
      gitEntries(
        { since: "not-a-ref" },
        schema,
        ["schema.graphql"],
        tmpDir,
        undefined,
        { cwd: repo.dir },
      ),
    ).rejects.toThrow('Invalid "changelog.since" ref "not-a-ref"');
    await expect(
      gitEntries(
        { since: "2024-01-01" },
        schema,
        ["schema.graphql"],
        tmpDir,
        undefined,
        { cwd: repo.dir },
      ),
    ).rejects.toThrow('Invalid "changelog.since" ref "2024-01-01"');
  });

  test("skips a URL schema path with a warning pointing to the snapshot source", async () => {
    expect.assertions(2);
    const repo = await createRepo();
    cleanup.push(repo.dir);
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
    cleanup.push(tmpDir);

    await expect(
      gitEntries(
        {},
        await loadCurrentSchema(repo.dir),
        ["https://example.com/schema.graphql"],
        tmpDir,
        undefined,
        { cwd: repo.dir },
      ),
    ).rejects.toThrow("requires at least one schema path");
    expect(logMock).toHaveBeenCalledWith(
      expect.stringContaining('Use "source: snapshot"'),
      "warn",
    );
  });

  test("warns on a shallow clone with the fetch-depth fix", async () => {
    expect.assertions(3);
    const repo = await createRepo();
    cleanup.push(repo.dir);
    const cloneParent = await mkdtemp(join(tmpdir(), "gqlmd-clone-"));
    cleanup.push(cloneParent);
    const cloneDir = join(cloneParent, "clone");
    execFileSync(
      "git",
      ["clone", "-q", "--depth", "1", `file://${repo.dir}`, cloneDir],
      { encoding: "utf8" },
    );
    const realClone = await realpath(cloneDir);
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
    cleanup.push(tmpDir);

    const entries = await gitEntries(
      {},
      await loadCurrentSchema(realClone),
      ["schema.graphql"],
      tmpDir,
      undefined,
      { cwd: realClone },
    );

    expect(logMock).toHaveBeenCalledWith(
      expect.stringContaining("shallow clone"),
      "warn",
    );
    expect(logMock).toHaveBeenCalledWith(
      expect.stringContaining("fetch-depth: 0"),
      "warn",
    );
    // Only the shallow history (1 commit) is available.
    expect(entries).toHaveLength(1);
  });

  test("adds an Unreleased entry for working-tree changes, never cached", async () => {
    expect.assertions(7);
    const repo = await createRepo();
    cleanup.push(repo.dir);
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
    cleanup.push(tmpDir);

    // Clean working tree: no Unreleased entry.
    const clean = await gitEntries(
      {},
      await loadCurrentSchema(repo.dir),
      ["schema.graphql"],
      tmpDir,
      undefined,
      { cwd: repo.dir },
    );
    expect(clean).toHaveLength(3);

    // Edit the working tree without committing.
    await writeFile(
      join(repo.dir, "schema.graphql"),
      "type Query { b: Int, d: Boolean }\n",
    );
    const dirty = await gitEntries(
      {},
      await loadCurrentSchema(repo.dir),
      ["schema.graphql"],
      tmpDir,
      undefined,
      { cwd: repo.dir },
    );

    expect(dirty).toHaveLength(4);
    expect(dirty[0]?.label).toBe("Unreleased");
    expect(dirty[0]?.ref).toBe("HEAD");
    expect(dirty[0]?.changes.length).toBeGreaterThan(0);
    // The committed history cache never contains the Unreleased entry.
    const cache = await readCacheFile(tmpDir);
    expect(JSON.stringify(cache.entries)).not.toContain("Unreleased");
  });

  test("caches the committed history (miss then hit)", async () => {
    expect.assertions(6);
    const repo = await createRepo();
    cleanup.push(repo.dir);
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
    cleanup.push(tmpDir);
    const schema = await loadCurrentSchema(repo.dir);
    const runtime = { cwd: repo.dir };

    // Miss: the history is walked (git log) and the cache is written.
    const first = await gitEntries(
      {},
      schema,
      ["schema.graphql"],
      tmpDir,
      undefined,
      runtime,
    );
    expect(countGitLogCalls()).toBeGreaterThan(0);
    const cache = await readCacheFile(tmpDir);
    expect(cache.entries).toHaveLength(3);

    // Poison the cache with a sentinel label: a hit serves it as-is.
    const cacheDir = join(tmpDir, "git-history-cache");
    const cacheName = (await readdir(cacheDir)).find((name) => {
      return name.startsWith("history-");
    })!;
    const cacheFile = join(cacheDir, cacheName);
    const poisoned = JSON.parse(await readFile(cacheFile, "utf8")) as {
      entries: ChangelogEntry[];
    };
    poisoned.entries[0] = {
      ...poisoned.entries[0],
      label: "SENTINEL",
    } as ChangelogEntry;
    await writeFile(cacheFile, JSON.stringify(poisoned, null, 2));

    // Hit: no history walk, and the sentinel is served from the cache.
    gitLogMock.mockClear();
    const second = await gitEntries(
      {},
      schema,
      ["schema.graphql"],
      tmpDir,
      undefined,
      runtime,
    );
    expect(countGitLogCalls()).toBe(0);
    expect(second[0]?.label).toBe("SENTINEL");
    expect(
      second.map((entry) => {
        return entry.ref;
      }),
    ).toEqual(
      first.map((entry) => {
        return entry.ref;
      }),
    );
  });

  test("reads a schema file marked export-ignore at every revision", async () => {
    expect.assertions(4);
    const dir = await realpath(
      await mkdtemp(join(tmpdir(), "gqlmd-changelog-test-")),
    );
    cleanup.push(dir);
    git(dir, "init", "-q", "-b", "main");
    git(dir, "config", "user.email", "test@example.com");
    git(dir, "config", "user.name", "Test");
    // `git archive` respects export-ignore and would silently exclude the
    // schema from the archive of every revision carrying the attribute.
    await writeFile(
      join(dir, ".gitattributes"),
      "schema.graphql export-ignore\n",
    );
    await writeFile(join(dir, "schema.graphql"), "type Query { a: String }\n");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "c1");
    const sha1 = git(dir, "rev-parse", "HEAD");
    await writeFile(
      join(dir, "schema.graphql"),
      "type Query { a: String, b: Int }\n",
    );
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "c2");
    const sha2 = git(dir, "rev-parse", "HEAD");
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
    cleanup.push(tmpDir);

    const entries = await gitEntries(
      {},
      await loadCurrentSchema(dir),
      ["schema.graphql"],
      tmpDir,
      undefined,
      { cwd: dir },
    );

    // Both revisions are read despite export-ignore, and the clean working
    // tree produces no spurious all-additions "Unreleased" entry.
    expect(
      entries.map((entry) => {
        return entry.ref;
      }),
    ).toEqual([sha2, sha1]);
    // c2 is diffed against c1, not against an empty schema.
    expect(
      entries[0]?.changes.some((c) => {
        return c.type.includes("TYPE_ADDED");
      }),
    ).toBe(false);
    expect(
      entries[0]?.changes.some((c) => {
        return c.type.includes("FIELD_ADDED") && c.message.includes("b");
      }),
    ).toBe(true);
    // c1 is the first schema revision: diffed against an empty baseline.
    expect(
      entries[1]?.changes.some((c) => {
        return c.type.includes("TYPE_ADDED");
      }),
    ).toBe(true);
  });

  test("loads a revision without the schema file as an empty schema", async () => {
    expect.assertions(3);
    const dir = await realpath(
      await mkdtemp(join(tmpdir(), "gqlmd-changelog-test-")),
    );
    cleanup.push(dir);
    git(dir, "init", "-q", "-b", "main");
    git(dir, "config", "user.email", "test@example.com");
    git(dir, "config", "user.name", "Test");
    await writeFile(join(dir, "README.md"), "hello\n");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "c1");
    const sha1 = git(dir, "rev-parse", "HEAD");
    await writeFile(join(dir, "schema.graphql"), "type Query { a: String }\n");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "c2");
    const sha2 = git(dir, "rev-parse", "HEAD");
    const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
    cleanup.push(tmpDir);

    // The since ref points at c1, where the schema file does not exist
    // yet: the baseline loads as an empty schema.
    const entries = await gitEntries(
      { since: sha1 },
      await loadCurrentSchema(dir),
      ["schema.graphql"],
      tmpDir,
      undefined,
      { cwd: dir },
    );

    expect(
      entries.map((entry) => {
        return entry.ref;
      }),
    ).toEqual([sha2]);
    expect(entries).toHaveLength(1);
    expect(
      entries[0]?.changes.some((c) => {
        return c.type.includes("TYPE_ADDED");
      }),
    ).toBe(true);
  });
});
