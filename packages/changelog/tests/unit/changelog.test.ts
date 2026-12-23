import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadSchema } from "@graphql-tools/load";
import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import { buildSchema } from "graphql";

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
import type { SchemaChange } from "@graphql-markdown/types";

import {
  DEFAULT_SNAPSHOT_DIR,
  defaultSnapshotDir,
  MAX_CHANGELOG_ENTRIES,
  MAX_MESSAGE_LENGTH,
  MAX_SNAPSHOT_ENTRIES,
  generateChangelog,
  isWithinDirectory,
  readSnapshotEntries,
  renderChangelog,
  updateSnapshot,
} from "../../src/index";
import { emptySchema } from "../../src/schema/loader";
import type { ChangelogEntry } from "../../src/index";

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

const change = (
  message: string,
  level: SchemaChange["criticality"]["level"] = "SAFE",
): SchemaChange => {
  return {
    type: "FIELD_ADDED",
    message,
    criticality: { level },
  };
};

describe("changelog", () => {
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

  describe("git source", () => {
    test("builds entries from a 3-commit repo with one tag, newest first", async () => {
      expect.assertions(9);
      const repo = await createRepo();
      cleanup.push(repo.dir);
      const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
      cleanup.push(tmpDir);

      const entries = await generateChangelog(
        {},
        await loadCurrentSchema(repo.dir),
        ["schema.graphql"],
        tmpDir,
        undefined,
        { cwd: repo.dir },
      );

      // 3 committed entries; the working tree is clean, so no Unreleased.
      expect(entries).toHaveLength(3);
      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toEqual([repo.sha3, repo.sha2, repo.sha1]);
      // Newest first: dates are non-increasing.
      expect(entries[0]?.date >= entries[1]?.date).toBe(true);
      // Label: the tag pointing at c2, the commit date elsewhere.
      expect(entries[1]?.label).toBe("v1.0.0");
      expect(entries[0]?.label).toBe(entries[0]?.date.slice(0, 10));
      expect(entries[2]?.label).toBe(entries[2]?.date.slice(0, 10));
      // c3 removed field `a`: a breaking change is reported.
      expect(
        entries[0]?.changes.some((c) => {
          return c.criticality.level === "BREAKING";
        }),
      ).toBe(true);
      // c2 added field `b` on top of c1: a safe, non-empty diff.
      expect(entries[1]?.changes.length).toBeGreaterThan(0);
      expect(
        entries[1]?.changes.every((c) => {
          return c.criticality.level === "SAFE";
        }),
      ).toBe(true);
    });

    test("labels: 'dates' ignores tags", async () => {
      expect.assertions(2);
      const repo = await createRepo();
      cleanup.push(repo.dir);
      const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
      cleanup.push(tmpDir);

      const entries = await generateChangelog(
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

    test("bounds the history with the since ref (tag and sha)", async () => {
      expect.assertions(4);
      const repo = await createRepo();
      cleanup.push(repo.dir);
      const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
      cleanup.push(tmpDir);
      const schema = await loadCurrentSchema(repo.dir);

      const sinceTag = await generateChangelog(
        { since: "v1.0.0" },
        schema,
        ["schema.graphql"],
        tmpDir,
        undefined,
        { cwd: repo.dir },
      );
      expect(
        sinceTag.map((entry) => {
          return entry.ref;
        }),
      ).toEqual([repo.sha3]);

      const sinceSha = await generateChangelog(
        { since: repo.sha1 },
        schema,
        ["schema.graphql"],
        tmpDir,
        undefined,
        { cwd: repo.dir },
      );
      expect(
        sinceSha.map((entry) => {
          return entry.ref;
        }),
      ).toEqual([repo.sha3, repo.sha2]);
      // The oldest entry diffs against the since baseline, not an empty
      // schema: no type is reported as added.
      expect(
        sinceSha[1]?.changes.some((c) => {
          return c.type.includes("TYPE_ADDED");
        }),
      ).toBe(false);
      expect(sinceSha[1]?.changes.length).toBeGreaterThan(0);
    });

    test("rejects an invalid since ref and a date", async () => {
      expect.assertions(2);
      const repo = await createRepo();
      cleanup.push(repo.dir);
      const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
      cleanup.push(tmpDir);
      const schema = await loadCurrentSchema(repo.dir);

      await expect(
        generateChangelog(
          { since: "not-a-ref" },
          schema,
          ["schema.graphql"],
          tmpDir,
          undefined,
          { cwd: repo.dir },
        ),
      ).rejects.toThrow('Invalid "changelog.since" ref "not-a-ref"');
      await expect(
        generateChangelog(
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
        generateChangelog(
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

      const entries = await generateChangelog(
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

    test("truncates the history at maxEntries and logs it", async () => {
      expect.assertions(4);
      const repo = await createRepo();
      cleanup.push(repo.dir);
      const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
      cleanup.push(tmpDir);

      const entries = await generateChangelog(
        {},
        await loadCurrentSchema(repo.dir),
        ["schema.graphql"],
        tmpDir,
        undefined,
        { cwd: repo.dir, maxEntries: 2 },
      );

      expect(MAX_CHANGELOG_ENTRIES).toBe(100);
      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toEqual([repo.sha3, repo.sha2]);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining("truncated"),
        "info",
      );
      // The oldest kept entry (c2) diffs against c1 (the first commit beyond
      // the bound), not against an empty schema.
      expect(
        entries[1]?.changes.some((c) => {
          return c.type.includes("TYPE_ADDED");
        }),
      ).toBe(false);
    });

    test("adds an Unreleased entry for working-tree changes, never cached", async () => {
      expect.assertions(7);
      const repo = await createRepo();
      cleanup.push(repo.dir);
      const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
      cleanup.push(tmpDir);

      // Clean working tree: no Unreleased entry.
      const clean = await generateChangelog(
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
      const dirty = await generateChangelog(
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
      const first = await generateChangelog(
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
      const second = await generateChangelog(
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
      await writeFile(
        join(dir, "schema.graphql"),
        "type Query { a: String }\n",
      );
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

      const entries = await generateChangelog(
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
      await writeFile(
        join(dir, "schema.graphql"),
        "type Query { a: String }\n",
      );
      git(dir, "add", ".");
      git(dir, "commit", "-qm", "c2");
      const sha2 = git(dir, "rev-parse", "HEAD");
      const tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-changelog-cache-"));
      cleanup.push(tmpDir);

      // The since ref points at c1, where the schema file does not exist
      // yet: the baseline loads as an empty schema.
      const entries = await generateChangelog(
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

  describe("snapshot source", () => {
    test("updateSnapshot writes an entry file with changes and SDL", async () => {
      expect.assertions(6);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const schemaV1 = buildSchema("type Query { a: String }");

      const entry = await updateSnapshot(schemaV1, dir);

      const names = await readdir(dir);
      expect(names).toHaveLength(1);
      expect(names[0]).toMatch(/\.json$/);
      const written = JSON.parse(
        await readFile(join(dir, names[0] as string), "utf8"),
      ) as { date: string; changes: SchemaChange[]; sdl: string };
      expect(written.sdl).toContain("type Query");
      expect(written.changes.length).toBeGreaterThan(0);
      expect(entry.changes).toEqual(written.changes);
      expect(entry.label).toBe(written.date.slice(0, 10));
    });

    test("the next updateSnapshot diffs against the newest entry", async () => {
      expect.assertions(3);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const schemaV1 = buildSchema("type Query { a: String }");
      const schemaV2 = buildSchema("type Query { a: String, b: Int }");

      await updateSnapshot(schemaV1, dir);
      const second = await updateSnapshot(schemaV2, dir);

      // Diffed against the v1 baseline: exactly the added field, not an
      // everything-added diff against an empty schema.
      expect(second.changes).toHaveLength(1);
      expect(second.changes[0]?.type).toContain("FIELD_ADDED");
      expect(second.changes[0]?.message).toContain("b");
    });

    test("readSnapshotEntries reads entries newest first", async () => {
      expect.assertions(3);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const write = async (date: string, message: string): Promise<void> => {
        await writeFile(
          join(dir, `${date.replaceAll(":", "-")}-abc123.json`),
          JSON.stringify({
            date,
            changes: [change(message)],
            sdl: "type Query { a: String }",
          }),
        );
      };
      await write("2024-01-01T00:00:00.000Z", "older");
      await write("2024-06-01T00:00:00.000Z", "newer");

      const entries = await readSnapshotEntries(dir);

      expect(entries).toHaveLength(2);
      expect(entries[0]?.changes[0]?.message).toBe("newer");
      expect(entries[1]?.changes[0]?.message).toBe("older");
    });

    test("a foreign newest-sorted file does not consume the entry cap", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      await writeFile(
        join(dir, "2024-01-01T00-00-00-000Z-abc123.json"),
        JSON.stringify({
          date: "2024-01-01T00:00:00.000Z",
          changes: [change("valid")],
          sdl: "type Query { a: String }",
        }),
      );
      await writeFile(join(dir, "notes.json"), JSON.stringify({ todo: 1 }));

      const entries = await readSnapshotEntries(dir, 1);

      expect(entries).toHaveLength(1);
      expect(entries[0]?.changes[0]?.message).toBe("valid");
    });

    test("a malformed newest entry falls back to the next valid one", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      await writeFile(
        join(dir, "2024-01-01T00-00-00-000Z-abc123.json"),
        JSON.stringify({
          date: "2024-01-01T00:00:00.000Z",
          changes: [change("valid")],
          sdl: "type Query { a: String }",
        }),
      );
      await writeFile(
        join(dir, "2024-06-01T00-00-00-000Z-def456.json"),
        "{ not json",
      );

      const entries = await readSnapshotEntries(dir, 1);

      expect(entries).toHaveLength(1);
      expect(entries[0]?.changes[0]?.message).toBe("valid");
    });

    test("skips a malformed entry file with a warning", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      await writeFile(join(dir, "broken.json"), "{ not json");
      await writeFile(
        join(dir, "2024-01-01T00-00-00-000Z-abc123.json"),
        JSON.stringify({
          date: "2024-01-01T00:00:00.000Z",
          changes: [],
          sdl: "type Query { a: String }",
        }),
      );

      const entries = await readSnapshotEntries(dir);

      expect(entries).toHaveLength(1);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining("broken.json"),
        "warn",
      );
    });

    test("generateChangelog ignores the schema location for the snapshot source", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      await updateSnapshot(buildSchema("type Query { a: String }"), dir);
      logMock.mockClear();

      const entries = await generateChangelog(
        { source: "snapshot", file: dir },
        buildSchema("type Query { a: String }"),
        "https://example.com/graphql",
        join(dir, "unused-tmp"),
        undefined,
        { cwd: dir },
      );

      expect(entries).toHaveLength(1);
      // a remote location is only a problem for the git source: no git warning
      expect(logMock).not.toHaveBeenCalled();
    });

    test("generateChangelog reads the snapshot directory", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      await updateSnapshot(buildSchema("type Query { a: String }"), dir);

      const entries = await generateChangelog(
        { source: "snapshot", file: dir },
        buildSchema("type Query { a: String }"),
        [],
        join(dir, "unused-tmp"),
        undefined,
        { cwd: dir },
      );

      expect(entries).toHaveLength(1);
      expect(DEFAULT_SNAPSHOT_DIR).toBe(".graphql-markdown/changelog");
    });

    test("generateChangelog reads the per-instance default snapshot directory", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const schema = buildSchema("type Query { a: String }");
      await updateSnapshot(schema, join(dir, defaultSnapshotDir("docs-v2")));

      const withId = await generateChangelog(
        { source: "snapshot" },
        schema,
        [],
        join(dir, "unused-tmp"),
        undefined,
        { cwd: dir, instanceId: "docs-v2" },
      );
      const withoutId = await generateChangelog(
        { source: "snapshot" },
        schema,
        [],
        join(dir, "unused-tmp"),
        undefined,
        { cwd: dir },
      );

      expect(withId).toHaveLength(1);
      expect(withoutId).toHaveLength(0);
    });

    test("generateChangelog rejects an out-of-project snapshot directory for an untrusted config", async () => {
      expect.assertions(1);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const outside = await mkdtemp(join(tmpdir(), "gqlmd-outside-"));
      cleanup.push(outside);

      await expect(
        generateChangelog(
          { source: "snapshot", file: outside },
          buildSchema("type Query { a: String }"),
          [],
          join(dir, "unused-tmp"),
          undefined,
          { cwd: dir },
        ),
      ).rejects.toThrow(/must stay inside the project directory/);
    });

    test("generateChangelog allows an out-of-project snapshot directory for a trusted config", async () => {
      expect.assertions(1);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const outside = await mkdtemp(join(tmpdir(), "gqlmd-outside-"));
      cleanup.push(outside);
      await updateSnapshot(buildSchema("type Query { a: String }"), outside);

      const entries = await generateChangelog(
        { source: "snapshot", file: outside },
        buildSchema("type Query { a: String }"),
        [],
        join(dir, "unused-tmp"),
        undefined,
        { cwd: dir, trusted: true },
      );

      expect(entries).toHaveLength(1);
    });

    test("generateChangelog rejects a symlink leaving the project for an untrusted config, allows it when trusted", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const outside = await mkdtemp(join(tmpdir(), "gqlmd-outside-"));
      cleanup.push(outside);
      await symlink(outside, join(dir, "link"));
      const config = { source: "snapshot", file: "link/changelog" } as const;
      const schema = buildSchema("type Query { a: String }");

      await expect(
        generateChangelog(
          config,
          schema,
          [],
          join(dir, "unused-tmp"),
          undefined,
          {
            cwd: dir,
          },
        ),
      ).rejects.toThrow(/must stay inside the project directory/);
      await expect(
        generateChangelog(
          config,
          schema,
          [],
          join(dir, "unused-tmp"),
          undefined,
          {
            cwd: dir,
            trusted: true,
          },
        ),
      ).resolves.toEqual([]);
    });

    test("generateChangelog rejects a .. traversal snapshot directory for an untrusted config", async () => {
      expect.assertions(1);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);

      await expect(
        generateChangelog(
          { source: "snapshot", file: "../outside" },
          buildSchema("type Query { a: String }"),
          [],
          join(dir, "unused-tmp"),
          undefined,
          { cwd: dir },
        ),
      ).rejects.toThrow(/must stay inside the project directory/);
    });

    test("updateSnapshot falls back to an empty baseline when the newest SDL is unloadable", async () => {
      expect.assertions(5);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      // A poisoned entry: SDL with an applied directive but no definition
      // (programmatic schemas, transforms) cannot be reloaded.
      await writeFile(
        join(dir, "2024-01-01T00-00-00-000Z-poisoned.json"),
        JSON.stringify({
          date: "2024-01-01T00:00:00.000Z",
          changes: [change("old change")],
          sdl: "type Query { a: String @auth }",
        }),
      );
      const schema = buildSchema("type Query { a: String, b: Int }");

      const entry = await updateSnapshot(schema, dir);

      // The update proceeds instead of throwing, with a warning...
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining("could not be loaded"),
        "warn",
      );
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining("empty baseline"),
        "warn",
      );
      // ...and a new entry file is written next to the poisoned one.
      expect(await readdir(dir)).toHaveLength(2);
      // The baseline is treated as empty: the changes match a first run of
      // the same schema against an empty directory.
      const firstRunDir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(firstRunDir);
      const firstRun = await updateSnapshot(schema, firstRunDir);
      expect(entry.changes).toEqual(firstRun.changes);
      expect(entry.changes.length).toBeGreaterThan(0);
    });

    test("updateSnapshot skips the write when nothing changed since the newest entry", async () => {
      expect.assertions(4);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const schema = buildSchema("type Query { a: String }");

      const first = await updateSnapshot(schema, dir);
      const second = await updateSnapshot(schema, dir);

      // No new entry file is written...
      expect(await readdir(dir)).toHaveLength(1);
      // ...and the no-op result identifies the existing newest entry.
      expect(second.ref).toBe(first.ref);
      expect(second.date).toBe(first.date);
      expect(second.changes).toHaveLength(0);
    });

    test("updateSnapshot still writes the initial entry when the first diff is empty", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);

      const entry = await updateSnapshot(emptySchema(), dir);

      expect(await readdir(dir)).toHaveLength(1);
      expect(entry.changes).toHaveLength(0);
    });

    test("readSnapshotEntries caps the entries at MAX_SNAPSHOT_ENTRIES, newest kept", async () => {
      expect.assertions(7);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      const total = MAX_SNAPSHOT_ENTRIES + 5;
      for (let index = 0; index < total; index++) {
        const date = new Date(
          Date.UTC(2024, 0, 1) + index * 86_400_000,
        ).toISOString();
        await writeFile(
          join(dir, `${date.replaceAll(":", "-")}-hash${index}.json`),
          JSON.stringify({
            date,
            changes: [change(`change ${index}`)],
            sdl: "type Query { a: String }",
          }),
        );
      }

      const entries = await readSnapshotEntries(dir);

      expect(MAX_SNAPSHOT_ENTRIES).toBe(100);
      expect(entries).toHaveLength(MAX_SNAPSHOT_ENTRIES);
      // The newest entries win: the oldest 5 are left unread.
      expect(entries[0]?.changes[0]?.message).toBe(`change ${total - 1}`);
      expect(entries.at(-1)?.changes[0]?.message).toBe(
        `change ${total - MAX_SNAPSHOT_ENTRIES}`,
      );
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining("truncated"),
        "info",
      );

      // An explicit lower cap is honored too.
      const two = await readSnapshotEntries(dir, 2);
      expect(two).toHaveLength(2);
      expect(two[0]?.changes[0]?.message).toBe(`change ${total - 1}`);
    });

    test("generateChangelog warns when git-only options are set with the snapshot source", async () => {
      expect.assertions(2);
      const dir = await mkdtemp(join(tmpdir(), "gqlmd-snapshot-"));
      cleanup.push(dir);
      await updateSnapshot(buildSchema("type Query { a: String }"), dir);

      const entries = await generateChangelog(
        { source: "snapshot", file: dir, since: "v1.0.0", labels: "dates" },
        buildSchema("type Query { a: String }"),
        [],
        join(dir, "unused-tmp"),
        undefined,
        { cwd: dir },
      );

      expect(entries).toHaveLength(1);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining('only apply to the "git" source'),
        "warn",
      );
    });
  });

  describe("isWithinDirectory", () => {
    test.each([
      ["the root itself", "/project", "/project", true],
      ["a direct child", "/project", "/project/snapshots", true],
      ["a nested child", "/project", "/project/a/b/c", true],
      ["a name starting with two dots", "/project", "/project/..config", true],
      ["a parent escape", "/project", "/outside", false],
      ["a .. traversal", "/project", "/project/../outside", false],
      ["the root itself as ..", "/project", "/project/..", false],
      ["a sibling", "/project", "/project-other", false],
    ])(
      "returns %s (root %s, candidate %s, expected %s)",
      (_label, root, candidate, expected) => {
        expect(isWithinDirectory(root, candidate)).toBe(expected);
      },
    );
  });

  describe("renderChangelog", () => {
    test("groups changes by criticality, newest entry first", () => {
      expect.assertions(8);
      const entries: ChangelogEntry[] = [
        {
          ref: "old",
          date: "2024-01-01T00:00:00.000Z",
          label: "old-label",
          changes: [change("old change")],
        },
        {
          ref: "new",
          date: "2024-06-01T00:00:00.000Z",
          label: "new-label",
          changes: [
            change("breaking change", "BREAKING"),
            change("dangerous change", "DANGEROUS"),
            change("safe change", "SAFE"),
            change("unknown change", "UNKNOWN"),
          ],
        },
      ];

      const mdx = renderChangelog(entries);

      // Newest entry first.
      expect(mdx.indexOf("## new-label")).toBeGreaterThanOrEqual(0);
      expect(mdx.indexOf("## old-label")).toBeGreaterThanOrEqual(0);
      expect(mdx.indexOf("## new-label")).toBeLessThan(
        mdx.indexOf("## old-label"),
      );
      // Criticality groups in order.
      const breaking = mdx.indexOf("### Breaking");
      const dangerous = mdx.indexOf("### Dangerous");
      const safe = mdx.indexOf("### Safe");
      const other = mdx.indexOf("### Other");
      expect(breaking).toBeGreaterThanOrEqual(0);
      expect(dangerous).toBeGreaterThanOrEqual(0);
      expect(safe).toBeGreaterThanOrEqual(0);
      expect(breaking < dangerous && dangerous < safe && safe < other).toBe(
        true,
      );
      expect(mdx).toContain("- breaking change");
    });

    test("escapes hostile messages and labels like descriptions", () => {
      expect.assertions(4);
      const entries: ChangelogEntry[] = [
        {
          ref: "x",
          date: "2024-01-01T00:00:00.000Z",
          label: "v1.0.0{evil}",
          changes: [
            change('Field {evil} <script>alert("x")</script> was added'),
          ],
        },
      ];

      const mdx = renderChangelog(entries);

      expect(mdx).toContain("&#x007B;");
      expect(mdx).toContain("&#x003C;script&#x003E;");
      expect(mdx).not.toContain("{evil}");
      expect(mdx).not.toContain("<script>");
    });

    test("truncates long messages to MAX_MESSAGE_LENGTH", () => {
      expect.assertions(3);
      const longMessage = "x".repeat(MAX_MESSAGE_LENGTH + 200);
      const entries: ChangelogEntry[] = [
        {
          ref: "x",
          date: "2024-01-01T00:00:00.000Z",
          label: "label",
          changes: [change(longMessage)],
        },
      ];

      const mdx = renderChangelog(entries);

      expect(MAX_MESSAGE_LENGTH).toBe(500);
      expect(mdx).toContain("…");
      expect(mdx).not.toContain(longMessage);
    });

    test("renders the empty changelog and empty entries", () => {
      expect.assertions(3);
      expect(renderChangelog([])).toContain("No schema changes recorded");
      const mdx = renderChangelog([
        {
          ref: "x",
          date: "2024-01-01T00:00:00.000Z",
          label: "label",
          changes: [],
        },
      ]);
      expect(mdx).toContain("_No changes._");
      expect(mdx).toContain("# Schema changes");
    });

    test("uses the formatter title when provided", () => {
      expect.assertions(2);
      const entries: ChangelogEntry[] = [
        {
          ref: "x",
          date: "2024-01-01T00:00:00.000Z",
          label: "label",
          changes: [change("a change")],
        },
      ];

      const plain = renderChangelog(entries);
      expect(plain.startsWith("# Schema changes")).toBe(true);

      const custom = renderChangelog(entries, {
        formatMDXTitle: (title: string) => {
          return `# Custom ${title}`;
        },
      } as never);
      expect(custom.startsWith("# Custom Schema changes")).toBe(true);
    });
  });
});
