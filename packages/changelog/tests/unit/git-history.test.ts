import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import { loadSchema } from "@graphql-tools/load";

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

import { compareSchemas } from "@graphql-markdown/diff";
import { log } from "@graphql-markdown/logger";

import type * as GitLog from "../../src/git/log";

/** Walk bound of the listing of the entries, when a test lowers it. */
const lowered = vi.hoisted(() => {
  return { walkBound: undefined as number | undefined };
});

vi.mock("../../src/git/log", async (importOriginal) => {
  const actual = await importOriginal<typeof GitLog>();
  return {
    ...actual,
    listSchemaCommits: async (
      ...args: Parameters<typeof actual.listSchemaCommits>
    ) => {
      args[4] ??= lowered.walkBound;
      return actual.listSchemaCommits(...args);
    },
  };
});

import { selectBadgedEntries } from "../../src/badges";
import { getGitSource } from "../../src/git/source";
import { generateChangelog } from "../../src/index";
import type { ChangelogEntry } from "../../src/index";

const logMock = vi.mocked(log);

/** Length of the object directory name of a loose git object. */
const OBJECT_DIR_LENGTH = 2;

const git = (cwd: string, ...args: string[]): string => {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
};

/** Runs git with a fixed committer and author date, on the given day. */
const gitAt = (cwd: string, day: number, ...args: string[]): void => {
  const date = `2024-01-${String(day).padStart(2, "0")}T12:00:00+00:00`;
  execFileSync("git", args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    },
  });
};

/** Writes files and commits them on the given day. */
const commit = async (
  dir: string,
  day: number,
  files: Record<string, string>,
): Promise<string> => {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(join(dir, file), content);
  }
  git(dir, "add", ".");
  gitAt(dir, day, "commit", "-qm", `day ${day}`);
  return git(dir, "rev-parse", "HEAD");
};

/**
 * Commits each content of a file in turn on the current branch, on the given
 * day. One `git fast-import` keeps long histories quick to create.
 */
const importCommits = (
  dir: string,
  day: number,
  file: string,
  contents: string[],
): void => {
  const branch = git(dir, "symbolic-ref", "HEAD");
  const date = Date.UTC(2024, 0, day, 12) / 1000;
  const stream = contents.map((content, index) => {
    return [
      `commit ${branch}`,
      `committer Test <test@example.com> ${date} +0000`,
      "data 0",
      // The first commit continues the branch.
      ...(index === 0 ? [`from ${branch}^0`] : []),
      `M 100644 inline ${file}`,
      `data ${Buffer.byteLength(content)}`,
      content,
    ].join("\n");
  });
  execFileSync("git", ["fast-import", "--quiet"], {
    cwd: dir,
    input: `${stream.join("\n")}\n`,
  });
  // fast-import leaves the index and the working tree behind.
  git(dir, "read-tree", "--reset", "-u", "HEAD");
};

const merge = (dir: string, day: number, branch: string): string => {
  gitAt(dir, day, "merge", "-q", "--no-ff", "-m", "merge", branch);
  return git(dir, "rev-parse", "HEAD");
};

/** A schema whose `Query` type has the given `Int` fields. */
const query = (...fields: string[]): string => {
  return `type Query { ${fields
    .map((field) => {
      return `${field}: Int`;
    })
    .join(" ")} }\n`;
};

const added = (field: string): string => {
  return `Object field 'Query.${field}' was added`;
};

/** The changes reported when the `Feature` type appears. */
const ADDED_FEATURE: string[] = [
  "Type 'Feature' was added",
  "Object field 'Feature.y' was added",
];

/** The committed entries as `[ref, change messages]` pairs. */
const summary = (entries: ChangelogEntry[]): [string, string[]][] => {
  return entries
    .filter((entry) => {
      return entry.ref !== "HEAD";
    })
    .map((entry) => {
      return [
        entry.ref,
        entry.changes.map((change) => {
          return change.message;
        }),
      ];
    });
};

describe("git source history", () => {
  let dir: string;
  let tmpDir: string;

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), "gqlmd-history-")));
    tmpDir = await mkdtemp(join(tmpdir(), "gqlmd-history-cache-"));
    git(dir, "init", "-q", "-b", "main");
    git(dir, "config", "user.email", "test@example.com");
    git(dir, "config", "user.name", "Test");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    lowered.walkBound = undefined;
    await rm(dir, { recursive: true, force: true });
    await rm(tmpDir, { recursive: true, force: true });
  });

  const run = async (
    options: {
      since?: string;
      location?: string;
      maxEntries?: number;
    } = {},
  ): Promise<ChangelogEntry[]> => {
    const location = options.location ?? "schema.graphql";
    return generateChangelog(
      options.since === undefined ? {} : { since: options.since },
      await loadSchema(join(dir, location), {
        loaders: [new GraphQLFileLoader()],
      }),
      location,
      tmpDir,
      undefined,
      { cwd: dir, maxEntries: options.maxEntries },
    );
  };

  describe("merges", () => {
    /**
     * main: base - x - merge; feature (cut from base, dated after x): y.
     */
    const mergedBranch = async () => {
      const base = await commit(dir, 1, { "schema.graphql": query("a") });
      git(dir, "switch", "-qc", "feature");
      await commit(dir, 3, { "schema.graphql": query("a", "y") });
      git(dir, "switch", "-q", "main");
      const x = await commit(dir, 2, { "schema.graphql": query("x", "a") });
      // Both sides edit the same line: resolve the merge by hand.
      git(
        dir,
        "merge",
        "-q",
        "--no-ff",
        "--no-commit",
        "-X",
        "ours",
        "feature",
      );
      await writeFile(join(dir, "schema.graphql"), query("x", "a", "y"));
      git(dir, "add", ".");
      gitAt(dir, 4, "commit", "-qm", "merge");
      return { base, x, merged: git(dir, "rev-parse", "HEAD") };
    };

    test("diffs each first-parent commit against its first parent", async () => {
      const { base, x, merged } = await mergedBranch();

      const [newest, older, oldest] = summary(await run());

      expect(newest).toStrictEqual([merged, [added("y")]]);
      expect(older).toStrictEqual([x, [added("x")]]);
      expect(oldest[0]).toBe(base);
    });

    test("keeps a change dated before the since tag but merged after it", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      git(dir, "switch", "-qc", "feature");
      await commit(dir, 2, { "feature.graphql": "type Feature { y: Int }\n" });
      git(dir, "switch", "-q", "main");
      await commit(dir, 3, { "schema.graphql": query("a", "t") });
      git(dir, "tag", "v1.0.0");
      const merged = merge(dir, 4, "feature");

      const entries = summary(
        await run({ since: "v1.0.0", location: "*.graphql" }),
      );

      expect(entries).toStrictEqual([[merged, ADDED_FEATURE]]);
    });

    test("reads since..HEAD when since is only reachable through a merge", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      git(dir, "switch", "-qc", "feature");
      const feature = await commit(dir, 5, {
        "feature.graphql": "type Feature { y: Int }\n",
      });
      git(dir, "switch", "-q", "main");
      const main = await commit(dir, 2, { "schema.graphql": query("a", "b") });
      const merged = merge(dir, 6, "feature");
      const last = await commit(dir, 7, {
        "schema.graphql": query("a", "b", "c"),
      });

      const entries = summary(
        await run({ since: feature, location: "*.graphql" }),
      );

      expect(entries).toStrictEqual([
        [last, [added("c")]],
        [merged, ADDED_FEATURE],
        [main, [added("b")]],
      ]);
    });

    test("does not read the trees of commits before since", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      const oldTree = git(dir, "rev-parse", "HEAD^{tree}");
      await commit(dir, 2, { "schema.graphql": query("a", "b") });
      const since = await commit(dir, 3, {
        "schema.graphql": query("a", "b", "c"),
      });
      const last = await commit(dir, 4, {
        "schema.graphql": query("a", "b", "c", "d"),
      });
      // Reading this tree would now fail.
      await rm(
        join(
          dir,
          ".git/objects",
          oldTree.slice(0, OBJECT_DIR_LENGTH),
          oldTree.slice(OBJECT_DIR_LENGTH),
        ),
      );

      expect(summary(await run({ since }))).toStrictEqual([
        [last, [added("d")]],
      ]);
    });

    test("uses the commit beyond the entry cap as baseline", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      await commit(dir, 2, { "schema.graphql": query("a", "b") });
      const last = await commit(dir, 3, {
        "schema.graphql": query("a", "b", "c"),
      });

      expect(summary(await run({ maxEntries: 1 }))).toStrictEqual([
        [last, [added("c")]],
      ]);
    });

    test("gives no entry the release of a tag set on a merged branch commit", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      git(dir, "switch", "-qc", "feature");
      await commit(dir, 2, { "schema.graphql": query("a", "b") });
      git(dir, "tag", "v1.0.0");
      git(dir, "switch", "-q", "main");
      const merged = merge(dir, 3, "feature");

      const { entries, latestRelease } = await getGitSource({
        config: {},
        schema: await loadSchema(join(dir, "schema.graphql"), {
          loaders: [new GraphQLFileLoader()],
        }),
        schemaPaths: ["schema.graphql"],
        tmpDir,
        compare: compareSchemas,
        compareOptions: undefined,
        cwd: dir,
        maxEntries: 10,
      });

      expect(latestRelease).toBe("v1.0.0");
      expect(entries[0]?.ref).toBe(merged);
      expect(entries[0]?.release).toBeUndefined();
      expect(entries[0]?.label).toBe("2024-01-03");
      expect(
        selectBadgedEntries(entries, { latest: "release", latestRelease }),
      ).toStrictEqual([]);
    });
  });

  describe("unparsable revisions", () => {
    test("skips the revision with one warning, keeping the previous baseline", async () => {
      const first = await commit(dir, 1, { "schema.graphql": query("a") });
      const broken = await commit(dir, 2, {
        "schema.graphql": "type Query {\n",
      });
      const last = await commit(dir, 3, {
        "schema.graphql": query("a", "b"),
      });

      const entries = summary(await run());

      expect(
        entries.map(([ref]) => {
          return ref;
        }),
      ).toStrictEqual([last, first]);
      expect(entries[0]?.[1]).toStrictEqual([added("b")]);
      const warnings = logMock.mock.calls.filter(([, level]) => {
        return level === "warn";
      });
      expect(warnings).toHaveLength(1);
      expect(String(warnings[0]?.[0])).toContain(broken.slice(0, 7));
      expect(String(warnings[0]?.[0])).not.toContain(tmpDir);
    });

    test("uses the next revision as baseline when the baseline fails", async () => {
      await commit(dir, 1, { "schema.graphql": "type Query {\n" });
      const since = git(dir, "rev-parse", "HEAD");
      await commit(dir, 2, { "schema.graphql": query("a") });
      const last = await commit(dir, 3, {
        "schema.graphql": query("a", "b"),
      });

      expect(summary(await run({ since }))).toStrictEqual([
        [last, [added("b")]],
      ]);
    });

    test("compares uncommitted changes with the last valid schema", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      await commit(dir, 2, { "schema.graphql": "type Query {\n" });
      await writeFile(join(dir, "schema.graphql"), query("a", "b"));

      const entries = await run();

      expect(entries[0]?.ref).toBe("HEAD");
      expect(
        entries[0]?.changes.map((change) => {
          return change.message;
        }),
      ).toStrictEqual([added("b")]);
      // One warning for the invalid commit: the one about HEAD.
      expect(logMock).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining("committed at HEAD"),
        "warn",
      );
    });

    test("keeps the oldest entry when the revision beyond the cap is invalid", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      await commit(dir, 2, { "schema.graphql": "type Query {\n" });
      const third = await commit(dir, 3, {
        "schema.graphql": query("a", "b"),
      });
      const fourth = await commit(dir, 4, {
        "schema.graphql": query("a", "b", "c"),
      });

      expect(summary(await run({ maxEntries: 2 }))).toStrictEqual([
        [fourth, [added("c")]],
        [third, [added("b")]],
      ]);
    });

    /** Commits `count` different invalid schemas after the first commit. */
    const commitInvalid = (count: number): void => {
      importCommits(
        dir,
        1,
        "schema.graphql",
        Array.from({ length: count }, (_value, index) => {
          return `type Query {\n# ${index}\n`;
        }),
      );
    };

    test("lists the first valid commit as initial when the cap lookup reaches the start", async () => {
      await commit(dir, 1, { "schema.graphql": "type Query {\n" });
      commitInvalid(1);
      const third = await commit(dir, 2, { "schema.graphql": query("a") });
      const fourth = await commit(dir, 3, {
        "schema.graphql": query("a", "b"),
      });

      const entries = await run({ maxEntries: 2 });

      expect(
        entries.map(({ ref, initial }) => {
          return [ref, initial];
        }),
      ).toStrictEqual([
        [fourth, undefined],
        [third, true],
      ]);
    });

    test("does not count the invalid commit at the cap in the lookup", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      commitInvalid(100);
      const third = await commit(dir, 2, {
        "schema.graphql": query("a", "b"),
      });
      const fourth = await commit(dir, 3, {
        "schema.graphql": query("a", "b", "c"),
      });

      expect(summary(await run({ maxEntries: 2 }))).toStrictEqual([
        [fourth, [added("c")]],
        [third, [added("b")]],
      ]);
    });

    test("does not count an invalid HEAD twice in the lookup", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      commitInvalid(100);
      await writeFile(join(dir, "schema.graphql"), query("a", "b"));

      const entries = await run({ maxEntries: 1 });

      expect(entries[0]?.ref).toBe("HEAD");
      expect(
        entries[0]?.changes.map((change) => {
          return change.message;
        }),
      ).toStrictEqual([added("b")]);
    });

    /** The changes of the entry of the uncommitted or committed revision. */
    const messages = (entry: ChangelogEntry | undefined): string[] => {
      return (entry?.changes ?? []).map((change) => {
        return change.message;
      });
    };

    test("does not count the commit behind an invalid HEAD twice", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      commitInvalid(100);
      await commit(dir, 2, { "other.txt": "unrelated" });
      await writeFile(join(dir, "schema.graphql"), query("a", "b"));

      const entries = await run({ maxEntries: 1 });

      expect(entries[0]?.ref).toBe("HEAD");
      expect(messages(entries[0])).toStrictEqual([added("b")]);
    });

    test("does not count the commit behind the walk bound twice", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      commitInvalid(100);
      await commit(dir, 2, { "other.txt": "unrelated" });
      const head = await commit(dir, 3, {
        "schema.graphql": query("a", "b"),
      });
      // The entries stop at a commit which did not change the schema.
      lowered.walkBound = 1;

      expect(summary(await run())).toStrictEqual([[head, [added("b")]]]);
    });

    test("warns about the commit without an entry when the lookup stops", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      commitInvalid(101);
      const third = await commit(dir, 2, {
        "schema.graphql": query("a", "b"),
      });
      const fourth = await commit(dir, 3, {
        "schema.graphql": query("a", "b", "c"),
      });

      expect(summary(await run({ maxEntries: 2 }))).toStrictEqual([
        [fourth, [added("c")]],
      ]);
      const named = logMock.mock.calls.filter(([message]) => {
        return String(message).includes("lists no entry");
      });
      expect(named).toHaveLength(1);
      expect(String(named[0]?.[0])).toContain(third.slice(0, 7));
    });

    test("compares uncommitted changes with a revision before since", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      await commit(dir, 2, { "schema.graphql": "type Query {\n" });
      const since = git(dir, "rev-parse", "HEAD");
      await commit(dir, 3, { "schema.graphql": "type Query {{\n" });
      await writeFile(join(dir, "schema.graphql"), query("a", "b"));

      const entries = await run({ since });

      expect(
        entries.map(({ ref, changes }) => {
          return [
            ref,
            changes.map((change) => {
              return change.message;
            }),
          ];
        }),
      ).toStrictEqual([["HEAD", [added("b")]]]);
    });

    test("says uncommitted changes are not listed without a valid revision", async () => {
      await commit(dir, 1, { "schema.graphql": "type Query {\n" });
      await writeFile(join(dir, "schema.graphql"), query("a"));

      await expect(run()).resolves.toStrictEqual([]);
      const warnings = logMock.mock.calls.map(([message]) => {
        return String(message);
      });
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain("no valid schema was found");
      expect(warnings[0]).toContain("uncommitted changes are not listed");
    });

    test("skips a revision with too many schema files, naming the limit", async () => {
      const first = await commit(dir, 1, { "s/a.graphql": query("a") });
      const many = Object.fromEntries(
        Array.from({ length: 1000 }, (_value, index) => {
          return [`s/t${index}.graphql`, `type T${index} { a: Int }\n`];
        }),
      );
      await commit(dir, 2, many);
      git(dir, "rm", "-rq", ...Object.keys(many));
      const last = await commit(dir, 3, { "s/a.graphql": query("a", "b") });

      const entries = await run({ location: "s/*.graphql" });

      expect(
        summary(entries).map(([ref]) => {
          return ref;
        }),
      ).toStrictEqual([last, first]);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining("more than 1000 GraphQL files"),
        "warn",
      );
    });

    test("shows the inner reason without any path", async () => {
      const spaced = "Client Acme Corp/schema.graphql";
      await commit(dir, 1, { [spaced]: query("a") });
      await commit(dir, 2, {
        [spaced]:
          '#import "./Secret Folder/x.graphql"\ntype Query { a: Int }\n',
      });
      await commit(dir, 3, { [spaced]: query("a", "b") });

      await run({ location: spaced });

      const warnings = logMock.mock.calls.map(([message]) => {
        return String(message);
      });
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain("Cannot find module <path>");
      expect(warnings[0]).not.toMatch(/Secret|Client|gqlmd-history/);
    });
  });

  describe("shallow clone", () => {
    test("reads the whole history once the missing commits are fetched", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      await commit(dir, 2, { "schema.graphql": query("a", "b") });
      await commit(dir, 3, { "schema.graphql": query("a", "b", "c") });
      const clone = `${dir}-clone`;
      git(dir, "clone", "-q", "--depth", "2", `file://${dir}`, clone);
      try {
        const read = async (): Promise<string[]> => {
          const entries = await generateChangelog(
            {},
            await loadSchema(join(clone, "schema.graphql"), {
              loaders: [new GraphQLFileLoader()],
            }),
            "schema.graphql",
            tmpDir,
            undefined,
            { cwd: clone },
          );
          return entries.map((entry) => {
            return entry.date;
          });
        };

        await expect(read()).resolves.toHaveLength(2);
        git(clone, "fetch", "-q", "--unshallow");
        await expect(read()).resolves.toHaveLength(3);
      } finally {
        await rm(clone, { recursive: true, force: true });
      }
    });
  });
});
