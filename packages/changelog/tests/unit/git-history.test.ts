import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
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
    walkSchemaCommits: (
      ...args: Parameters<typeof actual.walkSchemaCommits>
    ) => {
      args[4] ??= lowered.walkBound;
      return actual.walkSchemaCommits(...args);
    },
  };
});

// A short lookup keeps the histories that exceed it, and their tests, small.
vi.mock("../../src/git/limits", async (importOriginal) => {
  return { ...(await importOriginal<object>()), MAX_BASELINE_LOOKBACK: 5 };
});

import { selectBadgedEntries } from "../../src/badges";
import { listSchemaBlobsAtRef } from "../../src/git/adapter";
import { MAX_BASELINE_LOOKBACK } from "../../src/git/limits";
import { getGitSource } from "../../src/git/source";
import { createSchemaMatcher } from "../../src/schema/matcher";
import { resolveRepoPaths } from "../../src/schema/repo-paths";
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
      commitInvalid(MAX_BASELINE_LOOKBACK);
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
      commitInvalid(MAX_BASELINE_LOOKBACK);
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
      commitInvalid(MAX_BASELINE_LOOKBACK);
      await commit(dir, 2, { "other.txt": "unrelated" });
      await writeFile(join(dir, "schema.graphql"), query("a", "b"));

      const entries = await run({ maxEntries: 1 });

      expect(entries[0]?.ref).toBe("HEAD");
      expect(messages(entries[0])).toStrictEqual([added("b")]);
    });

    test("does not count the commit behind the walk bound twice", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      commitInvalid(MAX_BASELINE_LOOKBACK);
      await commit(dir, 2, { "other.txt": "unrelated" });
      const head = await commit(dir, 3, {
        "schema.graphql": query("a", "b"),
      });
      // The entries stop at a commit which did not change the schema.
      lowered.walkBound = 1;

      expect(summary(await run())).toStrictEqual([[head, [added("b")]]]);
    });

    test("walks past more invalid commits than a lookup loads to the entry before the cap", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      commitInvalid(MAX_BASELINE_LOOKBACK + 1);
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
      expect(warnings[0]).toContain("An #import must be a relative path");
      expect(warnings[0]).not.toMatch(/Secret|Client|gqlmd-history/);
    });
  });

  describe("schema files matching the location", () => {
    test.each([["**/*.graphql"], ["*.graphql"]])(
      "lists no entry for commits without a file matching %s",
      async (location) => {
        const first = await commit(dir, 1, { "schema.graphql": query("a") });
        await commit(dir, 2, { "README.md": "readme\n" });
        await commit(dir, 3, { "schema.gql": "type Other { a: Int }\n" });

        expect(
          summary(await run({ location })).map(([ref]) => {
            return ref;
          }),
        ).toStrictEqual([first]);
      },
    );

    test("ignores nested files a flat glob does not match", async () => {
      const first = await commit(dir, 1, { "schema.graphql": query("a") });
      await commit(dir, 2, {
        "fixtures/other.graphql": "type Other { a: Int }\n",
      });

      const entries = await run({ location: "*.graphql" });

      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toStrictEqual([first]);
    });

    test("drops entries without changes, except tagged and initial ones", async () => {
      const first = await commit(dir, 1, { "schema.graphql": query("a") });
      await commit(dir, 2, { "schema.graphql": `# one\n${query("a")}` });
      const tagged = await commit(dir, 3, {
        "schema.graphql": `# two\n${query("a")}`,
      });
      git(dir, "tag", "v1.0.0");

      const entries = summary(await run());

      expect(
        entries.map(([ref]) => {
          return ref;
        }),
      ).toStrictEqual([tagged, first]);
      expect(entries[0]?.[1]).toStrictEqual([]);
    });

    test.each([
      ["a literal file", "schema/internal.graphql"],
      ["a folder", "schema/internal"],
      ["a glob", "schema/**/internal*"],
    ])("leaves out what %s exclusion matches", async (_kind, exclusion) => {
      const excluded = exclusion.endsWith("/internal")
        ? "schema/internal/secret.graphql"
        : "schema/internal.graphql";
      const secret = (field: string): Record<string, string> => {
        return { [excluded]: `type Secret { ${field}: Int }\n` };
      };
      const first = await commit(dir, 1, {
        "schema/public.graphql": query("a"),
        ...secret("one"),
      });
      await commit(dir, 2, secret("two"));
      const last = await commit(dir, 3, {
        "schema/public.graphql": query("a", "b"),
        ...secret("three"),
      });
      const location = ["schema/**/*.graphql", `!${exclusion}`];
      const schema = await loadSchema(location, {
        cwd: dir,
        loaders: [new GraphQLFileLoader()],
      });
      // An uncommitted change of an excluded file is not "Unreleased".
      await writeFile(join(dir, excluded), "type Secret { four: Int }\n");

      const entries = await generateChangelog(
        {},
        schema,
        location,
        tmpDir,
        undefined,
        { cwd: dir },
      );

      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toStrictEqual([last, first]);
      expect(JSON.stringify(entries)).not.toContain("Secret");
    });

    test("fails when the exclusions remove every schema file of HEAD", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      const schema = await loadSchema(join(dir, "schema.graphql"), {
        loaders: [new GraphQLFileLoader()],
      });

      await expect(
        generateChangelog(
          {},
          schema,
          ["*.graphql", "!schema.graphql"],
          tmpDir,
          undefined,
          { cwd: dir },
        ),
      ).rejects.toThrow("found no .gql, .gqls, .graphql or .graphqls file");
    });

    test("takes exclusions alone as no schema location", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      const schema = await loadSchema(join(dir, "schema.graphql"), {
        loaders: [new GraphQLFileLoader()],
      });

      await expect(
        generateChangelog({}, schema, ["!schema.graphql"], tmpDir, undefined, {
          cwd: dir,
        }),
      ).rejects.toThrow("requires at least one schema path");
    });
  });

  describe("entry cap", () => {
    test("counts the listed entries, not the commits without changes", async () => {
      const first = await commit(dir, 1, { "schema.graphql": query("a") });
      const second = await commit(dir, 2, {
        "schema.graphql": query("a", "b"),
      });
      for (const day of [3, 4, 5]) {
        await commit(dir, day, {
          "schema.graphql": `# ${day}\n${query("a", "b")}`,
        });
      }

      const entries = await run({ maxEntries: 2 });

      expect(
        summary(entries).map(([ref]) => {
          return ref;
        }),
      ).toStrictEqual([second, first]);
      expect(logMock).not.toHaveBeenCalledWith(
        expect.stringContaining("truncated"),
        "info",
      );
    });

    test("reports a truncation when an older entry exists", async () => {
      await commit(dir, 1, { "schema.graphql": query("a") });
      const second = await commit(dir, 2, {
        "schema.graphql": query("a", "b"),
      });

      expect(summary(await run({ maxEntries: 1 }))).toStrictEqual([
        [second, [added("b")]],
      ]);
      expect(logMock).toHaveBeenCalledWith(
        "The changelog history is truncated to the newest 1 entries.",
        "info",
      );
    });
  });

  describe("unsupported schema files", () => {
    /** Commits `real/D.graphql` and the link `schema/dl` to that folder. */
    const linkFolder = async (): Promise<void> => {
      await mkdir(join(dir, "schema"), { recursive: true });
      await symlink("../real", join(dir, "schema/dl"));
      await commit(dir, 2, {
        "schema/a.graphql": query("a"),
        "real/D.graphql": "type D { a: Int }\n",
      });
    };

    test.each([["schema"], ["schema/**/*.graphql"]])(
      "fails on a linked folder inside %s",
      async (location) => {
        await linkFolder();

        await expect(run({ location })).rejects.toThrow(
          /symbolic link.* schema\/dl\. .*"!schema\/dl\/\*\*"/,
        );
      },
    );

    test("fails when the schema folder itself is a link", async () => {
      await symlink("real", join(dir, "schema"));
      await commit(dir, 1, { "real/a.graphql": query("a") });

      await expect(run({ location: "schema" })).rejects.toThrow(
        /symbolic link.* schema\. .*"!schema\/\*\*"/,
      );
    });

    test("fails on a submodule inside the schema folder", async () => {
      const first = await commit(dir, 1, { "schema/a.graphql": query("a") });
      git(
        dir,
        "update-index",
        "--add",
        "--cacheinfo",
        `160000,${first},schema/sub`,
      );
      gitAt(dir, 2, "commit", "-qm", "submodule");

      await expect(run({ location: "schema" })).rejects.toThrow(
        /through a submodule.* schema\/sub\. .*"!schema\/sub\/\*\*"/,
      );
    });

    test.each([
      ["schema", "!schema/dl"],
      ["schema", "!schema/dl/**"],
      ["schema", "!schema/dl/**/*"],
      ["schema", "!./schema/dl/**"],
      ["schema", "!**/dl/**"],
      ["schema/**/*.graphql", "!schema/dl/**/*.graphql"],
    ])(
      "ignores a linked folder that %s with %s leaves out",
      async (location, exclusion) => {
        await linkFolder();

        const entries = await generateChangelog(
          {},
          await loadSchema(join(dir, "schema/a.graphql"), {
            loaders: [new GraphQLFileLoader()],
          }),
          [location, exclusion],
          tmpDir,
          undefined,
          { cwd: dir },
        );

        expect(entries).toHaveLength(1);
      },
    );

    test.each([["schema/*.graphql"], ["other/**/*.graphql"]])(
      "ignores a linked folder %s does not go through",
      async (location) => {
        await commit(dir, 1, { "other/a.graphql": query("a") });
        await linkFolder();

        await expect(run({ location })).resolves.toHaveLength(1);
      },
    );

    test("ignores a link to a file that is not a schema file", async () => {
      await mkdir(join(dir, "schema"), { recursive: true });
      await symlink("../NOTES.md", join(dir, "schema/README.md"));
      await commit(dir, 1, {
        "schema/a.graphql": query("a"),
        "NOTES.md": "notes\n",
      });

      await expect(run({ location: "schema" })).resolves.toHaveLength(1);
    });

    test.each([
      ["a file outside the repository", "/etc/hosts", "h.txt"],
      ["a missing file of another folder", "../dl/R.md", "R.md"],
      ["a link leading outside the repository", "../other/h.md", "R.md"],
    ])("ignores a link to %s", async (_name, target, name) => {
      await mkdir(join(dir, "schema"), { recursive: true });
      await mkdir(join(dir, "other"), { recursive: true });
      await symlink("/etc/hosts", join(dir, "other/h.md"));
      await symlink(target, join(dir, "schema", name));
      await commit(dir, 1, {
        "schema/a.graphql": query("a"),
        "docs/notes.md": "notes\n",
      });

      await expect(
        run({ location: "schema/**/*.graphql" }),
      ).resolves.toHaveLength(1);
    });

    test.each([
      ["a folder without any schema file", "../docs", "dl"],
      ["a name with an unknown extension", "../docs", "v.next"],
    ])("fails on a link to %s", async (_name, target, name) => {
      await mkdir(join(dir, "schema"), { recursive: true });
      await symlink(target, join(dir, "schema", name));
      await commit(dir, 1, {
        "schema/a.graphql": query("a"),
        "docs/notes.md": "notes\n",
      });

      await expect(run({ location: "schema" })).rejects.toThrow(
        `"!schema/${name}/**"`,
      );
    });

    test.each([
      [
        "a link to a folder holding a link",
        { "s/x": "../mid", "mid/k": "../real" },
        ["s/x"],
      ],
      [
        "links to its own folder",
        { "s/a": ".", "s/b": ".", "s/c": "." },
        ["s/a", "s/b", "s/c"],
      ],
      [
        "folders linking to each other",
        { "s/x": "../t", "t/y": "../s" },
        ["s/x"],
      ],
    ])("lists %s without reading the targets", async (_name, links, listed) => {
      for (const [path, target] of Object.entries(links)) {
        await mkdir(dirname(join(dir, path)), { recursive: true });
        await symlink(target, join(dir, path));
      }
      await commit(dir, 1, {
        "s/q.graphql": query("a"),
        "real/D.graphql": "type D { a: Int }\n",
      });
      const matcher = createSchemaMatcher(resolveRepoPaths(dir, dir, ["s"]));

      const blobs = await listSchemaBlobsAtRef(dir, "HEAD", matcher, {});

      expect(
        blobs
          .filter(({ kind }) => {
            return kind === "link";
          })
          .map(({ path }) => {
            return path;
          }),
      ).toStrictEqual(listed);
      await expect(run({ location: "s/q.graphql" })).resolves.toHaveLength(1);
      await expect(
        generateChangelog(
          {},
          await loadSchema(join(dir, "s/q.graphql"), {
            loaders: [new GraphQLFileLoader()],
          }),
          "s",
          tmpDir,
          undefined,
          { cwd: dir },
        ),
      ).rejects.toThrow("symbolic link");
    });

    test("fails on a link kept by an extglob exclusion", async () => {
      await mkdir(join(dir, "s"), { recursive: true });
      await symlink("../lib", join(dir, "s/internal"));
      await commit(dir, 1, {
        "s/a.graphql": query("a"),
        "lib/i.graphql": "type I { a: Int }\n",
      });
      const location = ["s/**/*.graphql", "!s/!(internal)/**"];

      await expect(
        generateChangelog(
          {},
          await loadSchema(location, {
            cwd: dir,
            loaders: [new GraphQLFileLoader()],
          }),
          location,
          tmpDir,
          undefined,
          { cwd: dir },
        ),
      ).rejects.toThrow(/symbolic link.*s\/internal/s);
    });

    test("leaves out a link excluded from a hidden schema folder", async () => {
      await mkdir(join(dir, ".graphql"), { recursive: true });
      await symlink("../lib", join(dir, ".graphql/generated"));
      await commit(dir, 1, {
        ".graphql/a.graphql": query("a"),
        "lib/i.graphql": "type I { a: Int }\n",
      });
      const location = [".graphql/**/*.graphql", "!.graphql/generated/**/*"];

      await expect(
        generateChangelog(
          {},
          await loadSchema(location, {
            cwd: dir,
            loaders: [new GraphQLFileLoader()],
          }),
          location,
          tmpDir,
          undefined,
          { cwd: dir },
        ),
      ).resolves.toHaveLength(1);
    });

    test("only asks to select the real files for a name read as a pattern", async () => {
      await mkdir(join(dir, "schema"), { recursive: true });
      await symlink("../docs", join(dir, "schema/(d)"));
      await commit(dir, 1, { "schema/a.graphql": query("a") });

      await expect(run({ location: "schema" })).rejects.toThrow(
        /schema\/\(d\)\. Select the real files in "schema" instead\.$/,
      );
    });

    test("leaves a linked schema file out with the advised exclusion", async () => {
      await mkdir(join(dir, "s"), { recursive: true });
      await symlink("../lib/t.graphql", join(dir, "s/t.graphql"));
      await commit(dir, 1, {
        "s/a.graphql": query("a"),
        "lib/t.graphql": "type T { a: Int }\n",
      });

      await expect(run({ location: "s" })).rejects.toThrow(
        'adding "!s/t.graphql" to it.',
      );
      await expect(
        generateChangelog(
          {},
          await loadSchema(join(dir, "s/a.graphql"), {
            loaders: [new GraphQLFileLoader()],
          }),
          ["s", "!s/t.graphql"],
          tmpDir,
          undefined,
          { cwd: dir },
        ),
      ).resolves.toHaveLength(1);
    });

    test.each([
      ["at the root", "", ["s"], "s/dl", "!s/dl/**"],
      ["in a sub-folder", "pkg", ["s"], "pkg/s/dl", "!s/dl/**"],
      [
        "above the working folder",
        "pkg",
        ["s", "../shared"],
        "shared/dl",
        "!../shared/dl/**",
      ],
      [
        "to a file, in a sub-folder",
        "pkg",
        ["s"],
        "pkg/s/t.graphql",
        "!s/t.graphql",
      ],
    ])(
      "advises an exclusion which works for a link %s",
      async (_name, folder, locations, link, exclusion) => {
        const cwd = join(dir, folder);
        const files = Object.fromEntries(
          locations.map((location, index) => {
            const fields = `type T${index} { a: Int }\n`;
            return [join(folder, location, "a.graphql"), fields];
          }),
        );
        await mkdir(dirname(join(dir, link)), { recursive: true });
        await symlink(join(dir, "real"), join(dir, link));
        await commit(dir, 1, {
          ...files,
          "real/D.graphql": "type D { a: Int }\n",
        });
        const read = async (paths: string[]) => {
          return generateChangelog(
            {},
            await loadSchema(join(dir, folder, "s/a.graphql"), {
              loaders: [new GraphQLFileLoader()],
            }),
            paths,
            tmpDir,
            undefined,
            { cwd },
          );
        };

        await expect(read(locations)).rejects.toThrow(
          `adding "${exclusion}" to it.`,
        );

        const advised = [...locations, exclusion];
        await expect(read(advised)).resolves.toBeDefined();
        const loaded = await loadSchema(advised, {
          cwd,
          loaders: [new GraphQLFileLoader()],
        });
        expect(loaded.getType("D")).toBeUndefined();
        expect(loaded.getType("T0")).toBeDefined();
      },
    );

    test("fails on a link to a folder outside the repository", async () => {
      await mkdir(join(dir, "schema"), { recursive: true });
      await symlink("../../elsewhere", join(dir, "schema/dl"));
      await commit(dir, 1, { "schema/a.graphql": query("a") });

      await expect(run({ location: "schema" })).rejects.toThrow(
        "symbolic link",
      );
    });

    test("skips an old commit with a linked folder, with a warning", async () => {
      await linkFolder();
      const linked = git(dir, "rev-parse", "HEAD");
      git(dir, "rm", "-q", "schema/dl");
      const fixed = await commit(dir, 3, {
        "schema/a.graphql": query("a", "b"),
      });

      const entries = await run({ location: "schema" });

      expect(
        entries.map(({ ref }) => {
          return ref;
        }),
      ).toStrictEqual([fixed]);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(`${linked.slice(0, 7)}.*symbolic link`),
        ),
        "warn",
      );
    });

    test("fails on a symbolic link with a clear message", async () => {
      await commit(dir, 1, {
        "s/a.graphql": query("a"),
        "lib/t.graphql": "type T { a: Int }\n",
      });
      await symlink("../lib/t.graphql", join(dir, "s/t.graphql"));
      await commit(dir, 2, {});

      await expect(run({ location: "s/*.graphql" })).rejects.toThrow(
        "symbolic link",
      );
    });

    test("names the cause of an #import outside the location", async () => {
      await commit(dir, 1, {
        "s/a.graphql": '#import "../lib/t.graphql"\ntype Query { a: T }\n',
        "lib/t.graphql": "type T { a: Int }\n",
      });

      await run({ location: "s/a.graphql" });

      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining('the "schema" location selects'),
        "warn",
      );
    });
  });

  describe("linked worktree", () => {
    let linked: string;

    beforeEach(async () => {
      linked = `${dir}-linked`;
    });

    afterEach(async () => {
      await rm(linked, { recursive: true, force: true });
    });

    test("walks globbed and renamed schema files", async () => {
      await commit(dir, 1, { "s/a.graphql": query("a") });
      git(dir, "worktree", "add", "-q", "-b", "feature", linked);
      git(linked, "mv", "s/a.graphql", "s/b.graphql");
      const renamed = await commit(linked, 2, {
        "s/b.graphql": query("a", "b"),
      });
      const extended = await commit(linked, 3, {
        "s/more.graphql": "extend type Query { c: Int }\n",
        "s/internal.graphql": "type Secret { s: Int }\n",
      });
      // The main working tree moves elsewhere: its history must not be read.
      await commit(dir, 4, { "s/a.graphql": query("z") });

      const entries = await generateChangelog(
        {},
        await loadSchema(join(linked, "s/{b,more}.graphql"), {
          loaders: [new GraphQLFileLoader()],
        }),
        ["s/*.graphql", "!s/internal.graphql"],
        tmpDir,
        undefined,
        { cwd: linked },
      );

      expect(summary(entries).slice(0, 2)).toStrictEqual([
        [extended, [added("c")]],
        [renamed, [added("b")]],
      ]);
      expect(entries).toHaveLength(3);
    });

    test("reads linked folders and literal paths", async () => {
      await mkdir(join(dir, "s"), { recursive: true });
      await symlink("../real", join(dir, "s/dl"));
      await commit(dir, 1, {
        "s/p[1].graphql": query("a"),
        "real/D.graphql": "type D { a: Int }\n",
      });
      git(dir, "worktree", "add", "-q", "-b", "feature", linked);
      const read = async (location: string) => {
        return generateChangelog(
          {},
          await loadSchema(join(linked, "s/p[1].graphql"), {
            loaders: [new GraphQLFileLoader()],
          }),
          location,
          tmpDir,
          undefined,
          { cwd: linked },
        );
      };

      await expect(read("s/p[1].graphql")).resolves.toHaveLength(1);
      await expect(read("s")).rejects.toThrow("symbolic link");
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
