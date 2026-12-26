import { execFileSync } from "node:child_process";
import {
  symlink,
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import { loadSchema } from "@graphql-tools/load";

// Spy on isomorphic-git's log() to count history walks (cache hit/miss
// assertions). The fixture setup below still uses real `git` via execFileSync.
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

import { generateChangelog } from "../../src/index";
import { MAX_SCHEMA_FILE_BYTES } from "../../src/schema/files";
import type { ChangelogEntry } from "../../src/index";

const gitLogMock = vi.mocked(gitLog);
const logMock = vi.mocked(log);

/** Seconds in one hour, for back-dating scratch files. */
const HOUR_SECONDS = 3600;

const git = (cwd: string, ...args: string[]): string => {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
};

const commitAll = (dir: string, message: string): string => {
  git(dir, "add", ".");
  git(dir, "commit", "-qm", message);
  return git(dir, "rev-parse", "HEAD");
};

/** Creates an empty repository (no commit). */
const initRepo = async (): Promise<string> => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "gqlmd-gitsrc-")));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test");
  return dir;
};

/** Writes a schema file (creating its directory) and commits it. */
const commitSchema = async (
  dir: string,
  file: string,
  sdl: string,
): Promise<string> => {
  await mkdir(join(dir, file, ".."), { recursive: true });
  await writeFile(join(dir, file), sdl);
  return commitAll(dir, `update ${file}`);
};

const loadCurrent = async (dir: string, file = "schema.graphql") => {
  return loadSchema(join(dir, file), { loaders: [new GraphQLFileLoader()] });
};

const countGitLogCalls = (): number => {
  return gitLogMock.mock.calls.length;
};

describe("git source edge cases", () => {
  let cleanup: string[] = [];

  const track = async (dir: Promise<string> | string): Promise<string> => {
    const resolved = await dir;
    cleanup.push(resolved);
    return resolved;
  };

  const newTmpDir = async (): Promise<string> => {
    return track(mkdtemp(join(tmpdir(), "gqlmd-gitsrc-cache-")));
  };

  const run = async (
    dir: string,
    tmpDir: string,
    options: {
      config?: Parameters<typeof generateChangelog>[0];
      paths?: string[];
      runtime?: Parameters<typeof generateChangelog>[5];
      file?: string;
    } = {},
  ): Promise<ChangelogEntry[]> => {
    return generateChangelog(
      options.config ?? {},
      await loadCurrent(dir, options.file),
      options.paths ?? ["schema.graphql"],
      tmpDir,
      undefined,
      { cwd: dir, ...options.runtime },
    );
  };

  const cacheDirOf = (tmpDir: string): string => {
    return join(tmpDir, "git-history-cache");
  };

  const historyName = (index: number): string => {
    const prefix = "a".repeat(12);
    return `history-${prefix}-${prefix}-${String(index).padStart(12, "0")}.json`;
  };

  test.each([
    ["on its own branch", ["-b", "feature"]],
    ["with a detached HEAD", ["--detach"]],
  ])("reads the history of a linked worktree %s", async (_name, args) => {
    const dir = await track(initRepo());
    await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
    git(dir, "tag", "-am", "v1", "v1.0.0");
    const linked = join(await track(newTmpDir()), "linked");
    git(dir, "worktree", "add", "-q", ...args, linked);
    const sha = await commitSchema(
      linked,
      "schema.graphql",
      "type Query { a: Int b: Int }\n",
    );
    // The main working tree moves elsewhere: its HEAD must not be read.
    await commitSchema(dir, "schema.graphql", "type Query { c: Int }\n");

    const entries = await run(linked, await newTmpDir(), {
      config: { since: "v1.0.0" },
    });

    expect(
      entries.map(({ ref, changes }) => {
        return [
          ref,
          changes.map(({ path }) => {
            return path;
          }),
        ];
      }),
    ).toStrictEqual([[sha, ["Query.b"]]]);
  });

  const historyFiles = async (tmpDir: string): Promise<string[]> => {
    return (await readdir(cacheDirOf(tmpDir))).filter((name) => {
      return name.startsWith("history-");
    });
  };

  afterEach(async () => {
    vi.clearAllMocks();
    await Promise.all(
      cleanup.map(async (dir) => {
        return rm(dir, { recursive: true, force: true });
      }),
    );
    cleanup = [];
  });

  describe("errors", () => {
    test("rejects outside a git repository, keeping the cause", async () => {
      const dir = await track(
        realpath(await mkdtemp(join(tmpdir(), "gqlmd-norepo-"))),
      );
      await writeFile(join(dir, "schema.graphql"), "type Query { a: Int }\n");
      const error = await run(dir, await newTmpDir()).catch((e: unknown) => {
        return e as Error;
      });
      expect(error.message).toMatch(
        /requires a git repository, but the working directory is not inside one\./,
      );
      expect(error.message).toContain('"source: snapshot"');
      expect(error.cause).toBeInstanceOf(Error);
    });

    test("does not echo URL credentials when skipping a URL schema path", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      await run(dir, await newTmpDir(), {
        paths: [
          "schema.graphql",
          "https://user:secret@example.com/schema.graphql?token=abc",
        ],
      });
      const warnings = logMock.mock.calls.map(([message]) => {
        return String(message);
      });
      expect(
        warnings.some((message) => {
          return message.includes('"https://example.com"');
        }),
      ).toBe(true);
      expect(
        warnings.some((message) => {
          return message.includes("secret") || message.includes("token=abc");
        }),
      ).toBe(false);
    });

    test("keeps a schema file whose name starts with two dots", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "..schema.graphql", "type Query { a: Int }\n");
      await commitSchema(
        dir,
        "..schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      const entries = await run(dir, await newTmpDir(), {
        paths: ["..schema.graphql"],
        file: "..schema.graphql",
      });
      expect(
        entries.some((entry) => {
          return entry.changes.length > 0;
        }),
      ).toBe(true);
    });

    test("extracts and prunes outside an unsafe cache directory", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      const tmpDir = await newTmpDir();
      const elsewhere = await track(
        mkdtemp(join(tmpdir(), "gqlmd-elsewhere-")),
      );
      await symlink(elsewhere, cacheDirOf(tmpDir));
      await run(dir, tmpDir, { runtime: { isDefaultTmpDir: true } });
      expect(await readdir(elsewhere)).toStrictEqual([]);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining("The changelog cache folder is not used"),
        "warn",
      );
    });

    test("works without the git executable in PATH (pure-JS git)", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      const schema = await loadCurrent(dir);
      const tmpDir = await newTmpDir();
      const previous = process.env.PATH;
      process.env.PATH = "";
      try {
        const entries = await generateChangelog(
          {},
          schema,
          ["schema.graphql"],
          tmpDir,
          undefined,
          { cwd: dir },
        );
        expect(entries.length).toBeGreaterThan(0);
      } finally {
        process.env.PATH = previous;
      }
    });

    test("rejects an empty schema path list", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      await expect(run(dir, await newTmpDir(), { paths: [] })).rejects.toThrow(
        'The "git" changelog source requires at least one schema path. Use "source: snapshot" for remote or generated schemas.',
      );
    });

    test("rejects a schema path outside the repository", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      const error = await run(dir, await newTmpDir(), {
        paths: ["../elsewhere.graphql"],
      }).catch((e: unknown) => {
        return e as Error;
      });
      expect(error.message).toBe(
        'The schema path "../elsewhere.graphql" is outside the git repository. The "git" changelog source requires schema files committed to the repository; use "source: snapshot" otherwise.',
      );
    });

    test("rejects an absolute schema path outside the repository", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      const outside = await track(
        realpath(await mkdtemp(join(tmpdir(), "gqlmd-outside-"))),
      );
      const target = join(outside, "other.graphql");
      await expect(
        run(dir, await newTmpDir(), { paths: [target] }),
      ).rejects.toThrow("is outside the git repository");
    });

    test("only rejects a scheme at the start of a schema path", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      const entries = await run(dir, await newTmpDir(), {
        paths: ["schema.graphql", "docs/https://example.com/x.graphql"],
      });
      expect(entries).toHaveLength(1);
    });

    test("says the git folder of a pruned worktree is missing", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      const linked = join(await track(newTmpDir()), "linked");
      git(dir, "worktree", "add", "-q", "-b", "feature", linked);
      await rm(join(dir, ".git", "worktrees", "linked"), { recursive: true });

      await expect(run(linked, await newTmpDir())).rejects.toThrow(
        'the git folder of this worktree is missing. Run "git worktree repair"',
      );
    });

    test("does not suggest a repair for the missing git folder of a submodule", async () => {
      const dir = await track(newTmpDir());
      await writeFile(join(dir, ".git"), "gitdir: ../gone/.git/modules/sub\n");
      await writeFile(join(dir, "schema.graphql"), "type Query { a: Int }\n");

      await expect(run(dir, await newTmpDir())).rejects.toThrow(
        /the git folder this repository points to is missing\.$/,
      );
    });

    test("rejects an unborn HEAD with an actionable message", async () => {
      const dir = await track(initRepo());
      await writeFile(join(dir, "schema.graphql"), "type Query { a: Int }\n");
      const error = await run(dir, await newTmpDir()).catch((e: unknown) => {
        return e as Error;
      });
      expect(error.message).toBe(
        'The "git" changelog source could not resolve HEAD: the repository has no commits yet. Commit the schema files first, or use "source: snapshot" for schemas without git history.',
      );
      expect(error.cause).toBeInstanceOf(Error);
    });

    test("rejects schema paths holding no GraphQL SDL file", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      await commitSchema(dir, "introspection.json", "{}\n");
      const error = await run(dir, await newTmpDir(), {
        paths: ["introspection.json"],
      }).catch((e: unknown) => {
        return e as Error;
      });
      expect(error.message).toContain(
        "found no .gql, .gqls, .graphql or .graphqls",
      );
      expect(error.message).toContain('"introspection.json"');
    });

    test("extracts only the GraphQL files of a schema directory", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "api/schema.graphql", "type Query { a: Int }\n");
      await commitSchema(dir, "api/notes.txt", "x".repeat(1000));
      const entries = await run(dir, await newTmpDir(), {
        paths: ["api"],
        file: "api/schema.graphql",
      });
      // The notes-only commit changes no schema file: it has no entry.
      expect(
        entries.map((e) => {
          return e.changes.length > 0;
        }),
      ).toEqual([true]);
    });

    test("skips a schema file above the size limit with a warning", async () => {
      const dir = await track(initRepo());
      const huge = `type Query { a: Int }\n# ${"x".repeat(MAX_SCHEMA_FILE_BYTES)}\n`;
      await commitSchema(dir, "schema.graphql", huge);
      const entries = await run(dir, await newTmpDir());
      expect(entries.at(-1)?.changes).toHaveLength(0);
      expect(vi.mocked(log)).toHaveBeenCalledWith(
        expect.stringContaining("is larger than"),
        "warn",
      );
    });

    test("keeps the cause of an invalid since ref", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      const error = await run(dir, await newTmpDir(), {
        config: { since: "no-such-ref" },
      }).catch((e: unknown) => {
        return e as Error;
      });
      expect(error.message).toContain('Invalid "changelog.since" ref');
      expect(error.cause).toBeInstanceOf(Error);
    });

    test("rejects a since ref that is not an ancestor of HEAD", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      git(dir, "checkout", "-q", "--orphan", "other");
      const orphan = await commitSchema(
        dir,
        "other.graphql",
        "type Query { b: Int }\n",
      );
      git(dir, "checkout", "-q", "main");
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, c: Int }\n",
      );
      const error = await run(dir, await newTmpDir(), {
        config: { since: orphan },
      }).catch((e: unknown) => {
        return e as Error;
      });
      expect(error.message).toContain("is not an ancestor of HEAD");
    });

    test("does not reject an ancestor since ref when the entry cap is hit first", async () => {
      const dir = await track(initRepo());
      const sha1 = await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int }\n",
      );
      // More schema-touching commits than maxEntries (2): 3 commits after since.
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int, c: Int }\n",
      );
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { b: Int, c: Int }\n",
      );
      // maxEntries: 2 with 3 matching commits after since — must not throw
      // "not an ancestor" just because the cap was hit before reaching since.
      const entries = await run(dir, await newTmpDir(), {
        config: { since: sha1 },
        runtime: { maxEntries: 2 },
      });
      // 2 committed entries (capped) + possibly 1 unreleased entry.
      const committed = entries.filter((e) => {
        return e.ref !== "HEAD";
      });
      expect(committed.length).toBe(2);
    });

    test("marks only the entry compared against an empty schema as initial", async () => {
      const dir = await track(initRepo());
      const sha1 = await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int }\n",
      );
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      const all = await run(dir, await newTmpDir());
      const committed = all.filter((e) => {
        return e.ref !== "HEAD";
      });
      expect(
        committed.map((e) => {
          return e.initial;
        }),
      ).toEqual([undefined, true]);

      // The single entry after `since` is compared against the since ref.
      const since = (
        await run(dir, await newTmpDir(), { config: { since: sha1 } })
      ).filter((e) => {
        return e.ref !== "HEAD";
      });
      expect(since).toHaveLength(1);
      expect(since[0]?.initial).toBeUndefined();
    });

    test.each([["./schema.graphql"], ["."], ["./"]])(
      "matches the schema through the dot-relative path %s",
      async (schemaPath) => {
        const dir = await track(initRepo());
        await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
        await commitSchema(
          dir,
          "schema.graphql",
          "type Query { a: Int, b: Int }\n",
        );
        const schema = await loadCurrent(dir);
        const entries = await generateChangelog(
          {},
          schema,
          [schemaPath],
          await newTmpDir(),
          undefined,
          { cwd: dir },
        );
        expect(
          entries.some((e) => {
            return e.changes.length > 0;
          }),
        ).toBe(true);
      },
    );

    test("accepts an abbreviated commit sha as since ref", async () => {
      const dir = await track(initRepo());
      const sha1 = await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int }\n",
      );
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      const schema = await loadCurrent(dir);
      const entries = await generateChangelog(
        { since: sha1.slice(0, 7) },
        schema,
        ["schema.graphql"],
        await newTmpDir(),
        undefined,
        { cwd: dir },
      );
      // Only the second commit is after the since ref: were `since` ignored,
      // the first commit would produce a second entry.
      expect(entries).toHaveLength(1);
      expect(entries[0]!.ref).not.toBe(sha1);
      expect(entries[0]!.changes.length).toBeGreaterThan(0);
    });

    test("accepts an annotated tag as since ref", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      git(dir, "tag", "-a", "v1.0.0", "-m", "release");
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      const schema = await loadCurrent(dir);
      const entries = await generateChangelog(
        { since: "v1.0.0" },
        schema,
        ["schema.graphql"],
        await newTmpDir(),
        undefined,
        { cwd: dir },
      );
      expect(entries.length).toBeGreaterThan(0);
    });

    test("preserves the commit timezone offset in entry dates", async () => {
      const dir = await track(initRepo());
      // Commit with a non-UTC timezone (UTC-5).
      await writeFile(join(dir, "schema.graphql"), "type Query { a: Int }\n");
      git(dir, "add", ".");
      execFileSync("git", ["commit", "-qm", "c1"], {
        cwd: dir,
        env: {
          ...process.env,
          GIT_COMMITTER_DATE: "2024-06-15T23:30:00-05:00",
          GIT_AUTHOR_DATE: "2024-06-15T23:30:00-05:00",
        },
      });
      const schema = await loadCurrent(dir);
      const entries = await generateChangelog(
        {},
        schema,
        ["schema.graphql"],
        await newTmpDir(),
        undefined,
        { cwd: dir },
      );
      const committed = entries.filter((e) => {
        return e.ref !== "HEAD";
      });
      expect(committed.length).toBeGreaterThan(0);
      // The date must reflect the original wall-clock time, not shifted to UTC.
      expect(committed[0]?.date).toContain("2024-06-15");
      expect(committed[0]?.date).toContain("-05:00");
    });
  });

  describe("history", () => {
    test("handles schema files in sub-directories", async () => {
      const dir = await track(initRepo());
      await commitSchema(
        dir,
        "docs/api/schema.graphql",
        "type Query { a: Int }\n",
      );
      await commitSchema(
        dir,
        "docs/api/schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      const entries = await run(dir, await newTmpDir(), {
        paths: ["docs/api/schema.graphql"],
        file: "docs/api/schema.graphql",
      });
      expect(entries).toHaveLength(2);
      expect(
        entries[0]?.changes.map((c) => {
          return c.message;
        }),
      ).toEqual(["Object field 'Query.b' was added"]);
    });

    test("labels a commit with its first tag alphabetically, peeling annotated tags", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      git(dir, "tag", "v2.0.0-b");
      git(dir, "tag", "-a", "v2.0.0-a", "-m", "annotated");
      git(dir, "tag", "v2.0.0-c");
      const entries = await run(dir, await newTmpDir());
      expect(entries[0]?.label).toBe("v2.0.0-a");
    });

    test("labels a commit with its highest version tag, comparing segments numerically", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      git(dir, "tag", "v1.9.0");
      git(dir, "tag", "v1.10.0");
      const entries = await run(dir, await newTmpDir());
      expect(entries[0]?.label).toBe("v1.10.0");
    });

    test.each(["../x", "a/../b", "/abs", "a\\b", "a\u0001b"])(
      "rejects the unsafe since value %j",
      async (since) => {
        const dir = await track(initRepo());
        await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
        await expect(
          run(dir, await newTmpDir(), { config: { since } }),
        ).rejects.toThrow('Invalid "changelog.since" ref');
      },
    );

    test("orders commits by ancestry, not by committer timestamp", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      await writeFile(
        join(dir, "schema.graphql"),
        "type Query { a: Int, b: Int }\n",
      );
      git(dir, "add", ".");
      // The child commit claims a committer date older than its parent.
      execFileSync("git", ["commit", "-qm", "skewed"], {
        cwd: dir,
        env: {
          ...process.env,
          GIT_COMMITTER_DATE: "2001-01-01T00:00:00+00:00",
          GIT_AUTHOR_DATE: "2001-01-01T00:00:00+00:00",
        },
      });
      const entries = await run(dir, await newTmpDir());
      expect(entries).toHaveLength(2);
      expect(
        entries[0]?.changes.map((c) => {
          return c.message;
        }),
      ).toEqual(["Object field 'Query.b' was added"]);
    });

    test("lists a merge commit in place of the commits of its branch", async () => {
      const dir = await track(initRepo());
      const base = await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int }\n",
      );
      git(dir, "switch", "-qc", "feature");
      const feature = await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      git(dir, "switch", "-q", "main");
      await writeFile(join(dir, "other.txt"), "x\n");
      commitAll(dir, "other");
      git(dir, "merge", "-q", "--no-ff", "-m", "merge", "feature");
      const merge = git(dir, "rev-parse", "HEAD");
      const entries = await run(dir, await newTmpDir(), {
        config: { since: base },
      });
      const refs = entries.map((e) => {
        return e.ref;
      });
      expect(refs).toContain(merge);
      expect(refs).not.toContain(feature);
    });

    test("falls back to the commit date when no tag points at the commit", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      const entries = await run(dir, await newTmpDir());
      expect(entries[0]?.label).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    test("does not report a truncation when the history fits maxEntries exactly", async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      const entries = await run(dir, await newTmpDir(), {
        runtime: { maxEntries: 2 },
      });
      expect(entries).toHaveLength(2);
      expect(logMock).not.toHaveBeenCalledWith(
        expect.stringContaining("truncated"),
        "info",
      );
    });

    test("uses the since ref as baseline when the history fits maxEntries exactly", async () => {
      const dir = await track(initRepo());
      const first = await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int }\n",
      );
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      const entries = await run(dir, await newTmpDir(), {
        config: { since: first },
        runtime: { maxEntries: 1 },
      });
      expect(entries).toHaveLength(1);
      expect(entries[0]?.changes).toHaveLength(1);
    });

    test("skips submodule entries (non-blob) among the schema paths", async () => {
      const dir = await track(initRepo());
      const sha = await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int }\n",
      );
      git(dir, "update-index", "--add", "--cacheinfo", `160000,${sha},vendor`);
      git(dir, "commit", "-qm", "add gitlink");
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      const entries = await run(dir, await newTmpDir(), {
        paths: ["schema.graphql", "vendor"],
      });
      expect(entries.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe("cache", () => {
    const setup = async () => {
      const dir = await track(initRepo());
      await commitSchema(dir, "schema.graphql", "type Query { a: Int }\n");
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { a: Int, b: Int }\n",
      );
      await commitSchema(dir, "schema.graphql", "type Query { b: Int }\n");
      const tmpDir = await newTmpDir();
      await run(dir, tmpDir);
      const [name] = await historyFiles(tmpDir);
      const cacheFile = join(cacheDirOf(tmpDir), name as string);
      const cache = JSON.parse(await readFile(cacheFile, "utf8")) as {
        version: number;
        headSha: string;
        configHash: string;
        entries: unknown[];
      };
      return { dir, tmpDir, cacheFile, cache };
    };

    test("names the cache file after the repository, HEAD and config hashes", async () => {
      const { dir, tmpDir, cache } = await setup();
      const head = git(dir, "rev-parse", "HEAD");
      const [name] = await historyFiles(tmpDir);
      expect(name).toBe(
        `history-${(name as string).slice(8, 20)}-${head.slice(0, 12)}-${cache.configHash.slice(0, 12)}.json`,
      );
      expect(name).toMatch(
        /^history-[0-9a-f]{12}-[0-9a-f]{12}-[0-9a-f]{12}\.json$/,
      );
    });

    test.each([
      ["version", 999],
      ["headSha", "0".repeat(40)],
      ["configHash", "different"],
    ])("treats a mismatching %s as a miss", async (key, value) => {
      const { dir, tmpDir, cacheFile, cache } = await setup();
      await writeFile(cacheFile, JSON.stringify({ ...cache, [key]: value }));
      gitLogMock.mockClear();
      await run(dir, tmpDir);
      expect(countGitLogCalls()).toBeGreaterThan(0);
    });

    test("treats a cache without an entries array as a miss", async () => {
      const { dir, tmpDir, cacheFile, cache } = await setup();
      await writeFile(cacheFile, JSON.stringify({ ...cache, entries: {} }));
      gitLogMock.mockClear();
      await run(dir, tmpDir);
      expect(countGitLogCalls()).toBeGreaterThan(0);
    });

    test("treats unreadable JSON as a miss", async () => {
      const { dir, tmpDir, cacheFile } = await setup();
      await writeFile(cacheFile, "{ not json");
      gitLogMock.mockClear();
      const entries = await run(dir, tmpDir);
      expect(entries).toHaveLength(3);
      expect(countGitLogCalls()).toBeGreaterThan(0);
    });

    const poison = async (cacheFile: string, cache: { entries: unknown[] }) => {
      const entries = cache.entries.map((entry, index) => {
        return index === 0
          ? { ...(entry as object), label: "SENTINEL" }
          : entry;
      });
      await writeFile(cacheFile, JSON.stringify({ ...cache, entries }));
    };

    test("distrusts a loose default cache directory (cache miss)", async () => {
      const { dir, tmpDir, cacheFile, cache } = await setup();
      await poison(cacheFile, cache);
      await chmod(cacheDirOf(tmpDir), 0o777);
      gitLogMock.mockClear();
      const entries = await run(dir, tmpDir, {
        runtime: { isDefaultTmpDir: true },
      });
      expect(entries[0]?.label).not.toBe("SENTINEL");
      expect(countGitLogCalls()).toBeGreaterThan(0);
    });

    test("trusts a user-provided cache directory regardless of permissions", async () => {
      const { dir, tmpDir, cacheFile, cache } = await setup();
      await poison(cacheFile, cache);
      await chmod(cacheDirOf(tmpDir), 0o777);
      gitLogMock.mockClear();
      const entries = await run(dir, tmpDir);
      expect(entries[0]?.label).toBe("SENTINEL");
      expect(countGitLogCalls()).toBe(0);
    });

    test("serves a matching cache without walking the history", async () => {
      const { dir, tmpDir } = await setup();
      gitLogMock.mockClear();
      await run(dir, tmpDir);
      expect(countGitLogCalls()).toBe(0);
    });

    test("invalidates the cache when a tag is added at an unchanged HEAD", async () => {
      const { dir, tmpDir } = await setup();
      git(dir, "tag", "v9.9.9");
      gitLogMock.mockClear();
      const entries = await run(dir, tmpDir);
      expect(countGitLogCalls()).toBeGreaterThan(0);
      expect(entries[0]?.label).toBe("v9.9.9");
    });

    test("invalidates the cache when a relative diff module changes", async () => {
      const { dir, tmpDir } = await setup();
      const config = { diff: { module: "./diff.mjs", method: "x" } };
      await writeFile(join(dir, "diff.mjs"), "export const a = 1;\n");
      await run(dir, tmpDir, { config });
      gitLogMock.mockClear();
      await run(dir, tmpDir, { config });
      expect(countGitLogCalls()).toBe(0);
      await writeFile(join(dir, "diff.mjs"), "export const a = 2;\n");
      gitLogMock.mockClear();
      await run(dir, tmpDir, { config });
      expect(countGitLogCalls()).toBeGreaterThan(0);
    });

    test("invalidates the cache when an absolute-path diff module changes", async () => {
      const { dir, tmpDir } = await setup();
      const modulePath = join(dir, "abs-diff.mjs");
      const config = { diff: { module: modulePath, method: "x" } };
      await writeFile(modulePath, "export const a = 1;\n");
      await run(dir, tmpDir, { config });
      gitLogMock.mockClear();
      await run(dir, tmpDir, { config });
      expect(countGitLogCalls()).toBe(0);
      await writeFile(modulePath, "export const a = 2;\n");
      gitLogMock.mockClear();
      await run(dir, tmpDir, { config });
      expect(countGitLogCalls()).toBeGreaterThan(0);
    });

    test("skips malformed cached entries with a plural warning", async () => {
      const { dir, tmpDir, cacheFile, cache } = await setup();
      await writeFile(
        cacheFile,
        JSON.stringify({ ...cache, entries: [...cache.entries, {}] }),
      );
      const entries = await run(dir, tmpDir);
      expect(entries).toHaveLength(3);
      expect(logMock).toHaveBeenCalledWith(
        "The changelog cache contained 1 malformed entry (skipped); 3 valid entries were kept.",
        "warn",
      );
    });

    test("uses singular wording for one valid entry and plural for malformed ones", async () => {
      const { dir, tmpDir, cacheFile, cache } = await setup();
      await writeFile(
        cacheFile,
        JSON.stringify({
          ...cache,
          entries: [cache.entries[0], {}, "x"],
        }),
      );
      await run(dir, tmpDir);
      expect(logMock).toHaveBeenCalledWith(
        "The changelog cache contained 2 malformed entries (skipped); 1 valid entry was kept.",
        "warn",
      );
    });

    test("does not warn when every cached entry is valid", async () => {
      const { dir, tmpDir } = await setup();
      await run(dir, tmpDir);
      expect(logMock).not.toHaveBeenCalledWith(
        expect.stringContaining("malformed"),
        "warn",
      );
    });

    test("prunes history files beyond the newest ten, leaving other files alone", async () => {
      const { dir, tmpDir } = await setup();
      const cacheDir = cacheDirOf(tmpDir);
      const now = Date.now() / 1000;
      const stale: string[] = [];
      for (let index = 0; index < 12; index++) {
        const name = historyName(index);
        await writeFile(join(cacheDir, name), "{}");
        // index 0 is the oldest.
        await utimes(
          join(cacheDir, name),
          now - (100 - index) * HOUR_SECONDS,
          now - (100 - index) * HOUR_SECONDS,
        );
        stale.push(name);
      }
      await writeFile(join(cacheDir, "notes.json"), "{}");
      await writeFile(join(cacheDir, "history-other.txt"), "x");
      await writeFile(join(cacheDir, "my-history-a.json"), "{}");
      await writeFile(join(cacheDir, "history-mine.json"), "{}");
      // Force a cache write: change HEAD.
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { b: Int, c: Int }\n",
      );
      await run(dir, tmpDir);
      const names = await readdir(cacheDir);
      const kept = names.filter((name) => {
        return (
          name.startsWith("history-") &&
          name.endsWith(".json") &&
          name !== "history-mine.json"
        );
      });
      expect(kept).toHaveLength(10);
      // The newest old files survive, the oldest are pruned.
      expect(kept).toContain(stale[11]);
      expect(kept).not.toContain(stale[0]);
      expect(kept).not.toContain(stale[1]);
      expect(names).toEqual(
        expect.arrayContaining([
          "notes.json",
          "history-other.txt",
          "my-history-a.json",
          "history-mine.json",
        ]),
      );
    });

    test("keeps ten or fewer history files", async () => {
      const { dir, tmpDir } = await setup();
      const cacheDir = cacheDirOf(tmpDir);
      for (let index = 0; index < 8; index++) {
        await writeFile(join(cacheDir, historyName(index)), "{}");
      }
      await commitSchema(
        dir,
        "schema.graphql",
        "type Query { b: Int, c: Int }\n",
      );
      await run(dir, tmpDir);
      // 1 initial + 8 + 1 new = 10: nothing is pruned.
      expect(await historyFiles(tmpDir)).toHaveLength(10);
    });

    test("removes stale work directories but keeps recent ones", async () => {
      const { dir, tmpDir } = await setup();
      const cacheDir = cacheDirOf(tmpDir);
      const old = join(cacheDir, "work-stale1");
      const recent = join(cacheDir, "work-recent");
      const other = join(cacheDir, "keep-me");
      await mkdir(old);
      await mkdir(recent);
      await mkdir(other);
      const past = Date.now() / 1000 - 2 * HOUR_SECONDS;
      await utimes(old, past, past);
      await utimes(other, past, past);
      await run(dir, tmpDir);
      const names = await readdir(cacheDir);
      expect(names).not.toContain("work-stale1");
      expect(names).toContain("work-recent");
      expect(names).toContain("keep-me");
      // The run's own scratch directory is removed.
      expect(
        names.filter((name) => {
          return name.startsWith("work-");
        }),
      ).toEqual(["work-recent"]);
    });
  });
});
