import { execFileSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

const scratch = vi.hoisted(() => {
  return { dir: undefined as string | undefined };
});

vi.mock("node:os", async (importOriginal) => {
  const actual = await importOriginal<{ tmpdir: () => string }>();
  return {
    ...actual,
    tmpdir: () => {
      return scratch.dir ?? actual.tmpdir();
    },
  };
});

vi.mock("@graphql-markdown/logger", () => {
  return {
    log: vi.fn(),
    LogLevel: { info: "info", warn: "warn" },
  };
});

import { log } from "@graphql-markdown/logger";

import {
  checkSchemaChanges,
  getSchemaChanges,
  getSchemaHash,
  updateSchemaReference,
  validateOptions,
} from "../../src/index";

const METHOD = "SCHEMA-DIFF";
const BASE_SDL = "type Query { a: Int }";
const CHANGED_SDL = "type Query { a: Int b: Int }";

const base = buildSchema(BASE_SDL);
const changed = buildSchema(CHANGED_SDL);

describe("diff module", () => {
  let root: string;
  let repo: string;
  let refDir: string;

  const git = (...args: string[]): string => {
    return execFileSync("git", args, {
      cwd: repo,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.com",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.com",
      },
    }).trim();
  };

  const commit = async (sdl: string): Promise<void> => {
    await writeFile(join(repo, "schema.graphql"), `${sdl}\n`);
    git("add", ".");
    git("commit", "-qm", "schema");
  };

  const options = (
    ref: string = "main",
    schemaLocation: unknown = "schema.graphql",
  ) => {
    return { ref, schemaLocation };
  };

  /** Both functions, as core calls them. */
  const run = async (
    schema: typeof base,
    moduleOptions: Record<string, unknown> = options(),
  ) => {
    const changes = await getSchemaChanges(
      schema,
      refDir,
      METHOD,
      moduleOptions,
    );
    const isChanged = await checkSchemaChanges(
      schema,
      refDir,
      METHOD,
      moduleOptions,
    );
    return { changes, isChanged };
  };

  const warnings = (): string[] => {
    return vi
      .mocked(log)
      .mock.calls.filter(([, level]) => {
        return level === "warn";
      })
      .map(([message]) => {
        return String(message);
      });
  };

  beforeEach(async () => {
    vi.mocked(log).mockClear();
    scratch.dir = undefined;
    root = await realpath(await mkdtemp(join(tmpdir(), "diff-git-method-")));
    repo = join(root, "repo");
    refDir = join(root, "reference");
    scratch.dir = join(root, "scratch");
    await mkdir(repo);
    await mkdir(refDir);
    await mkdir(scratch.dir);
    git("init", "-q", "-b", "main");
    await commit(BASE_SDL);
    vi.spyOn(process, "cwd").mockReturnValue(repo);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    scratch.dir = undefined;
    await rm(root, { recursive: true, force: true });
  });

  describe("without a record", () => {
    test("is unchanged for the schema committed at the ref", async () => {
      await expect(run(base)).resolves.toStrictEqual({
        changes: [],
        isChanged: false,
      });
      expect(warnings()).toStrictEqual([]);
    });

    test("lists the changes against the ref", async () => {
      const result = await run(changed);

      expect(result.isChanged).toBe(true);
      expect(result.changes).toMatchObject([
        { type: "FIELD_ADDED", path: "Query.b" },
      ]);
      expect(warnings()).toStrictEqual([]);
    });

    test.each([
      ["branch", "feature"],
      ["remote branch", "origin/main"],
      ["tag", "v1"],
      ["annotated tag", "v2"],
      ["short sha", undefined],
    ])("reads a %s", async (_, ref) => {
      const sha = git("rev-parse", "HEAD");
      git("branch", "feature");
      git("update-ref", "refs/remotes/origin/main", sha);
      git("tag", "v1");
      git("tag", "-a", "v2", "-m", "v2");
      await commit(CHANGED_SDL);

      await expect(
        run(base, options(ref ?? sha.slice(0, 7))),
      ).resolves.toStrictEqual({ changes: [], isChanged: false });
    });

    test.each([
      ["a pointer object", { "schema.graphql": {} }],
      ["a list with a glob", ["*.graphql"]],
    ])("reads %s", async (_, location) => {
      await expect(run(base, options("main", location))).resolves.toStrictEqual(
        { changes: [], isChanged: false },
      );
    });
  });

  describe("with a record", () => {
    test("is unchanged for the recorded schema, whatever the ref", async () => {
      await updateSchemaReference(changed, refDir, METHOD);

      await expect(run(changed, options("missing"))).resolves.toStrictEqual({
        changes: [],
        isChanged: false,
      });
      expect(warnings()).toStrictEqual([]);
    });

    test("is changed for another schema, with the changes against the ref", async () => {
      await updateSchemaReference(base, refDir, METHOD);

      const result = await run(changed);

      expect(result.isChanged).toBe(true);
      expect(result.changes).toMatchObject([{ path: "Query.b" }]);
    });

    test.each([
      ["equals the ref", "main"],
      ["cannot be compared with the ref", "missing"],
    ])("is changed when the schema %s only", async (_, ref) => {
      await updateSchemaReference(changed, refDir, METHOD);

      await expect(run(base, options(ref))).resolves.toStrictEqual({
        changes: undefined,
        isChanged: true,
      });
      expect(warnings()).toStrictEqual([]);
    });

    test("is changed when the record cannot be read", async () => {
      await mkdir(join(refDir, ".schema"));

      const result = await run(base);

      expect(result).toStrictEqual({ changes: undefined, isChanged: true });
      expect(warnings()).toHaveLength(1);
    });
  });

  test.runIf(process.platform !== "win32")(
    "is changed with one warning for an unsafe reference folder",
    async () => {
      await writeFile(join(root, "file"), "");
      refDir = join(root, "file");

      await expect(
        run(base, { ...options(), isDefaultTmpDir: true }),
      ).resolves.toStrictEqual({ changes: undefined, isChanged: true });
      expect(warnings()).toHaveLength(1);
    },
  );

  test.runIf(process.platform !== "win32")(
    "is changed until the next generation for a folder that had to be tightened",
    async () => {
      const moduleOptions = { ...options(), isDefaultTmpDir: true };
      // The folder safety check also covers up to three parents: keep them in root.
      refDir = join(root, "cache", "docs", "reference");
      await mkdir(refDir, { recursive: true, mode: 0o700 });
      await updateSchemaReference(base, refDir, METHOD);
      await chmod(refDir, 0o777);

      for (let call = 0; call < 2; call += 1) {
        await expect(run(base, moduleOptions)).resolves.toStrictEqual({
          changes: undefined,
          isChanged: true,
        });
        await expect(readFile(join(refDir, ".schema"), "utf8")).resolves.toBe(
          "",
        );
      }
      expect(warnings()).toStrictEqual([]);
      await updateSchemaReference(base, refDir, METHOD);
      await expect(run(base, moduleOptions)).resolves.toStrictEqual({
        changes: [],
        isChanged: false,
      });
    },
  );

  test.each([
    ["fields", "type Query { a: Int b: Int }", "type Query { b: Int a: Int }"],
    [
      "arguments",
      "type Query { a(x: Int, y: Int): Int }",
      "type Query { a(y: Int, x: Int): Int }",
    ],
    [
      "enum values",
      "enum E { A B } type Query { a: E }",
      "enum E { B A } type Query { a: E }",
    ],
    [
      "the schema description",
      '"one" schema { query: Query } type Query { a: Int }',
      '"two" schema { query: Query } type Query { a: Int }',
    ],
  ])(
    "is changed against the ref for another order or text of %s",
    async (_, committed, current) => {
      await commit(committed);

      await expect(run(buildSchema(current))).resolves.toStrictEqual({
        changes: undefined,
        isChanged: true,
      });
      await expect(run(buildSchema(committed))).resolves.toStrictEqual({
        changes: [],
        isChanged: false,
      });
      expect(warnings()).toStrictEqual([]);
    },
  );

  test.each([
    ["in folder order", ["schema/**/*.graphql", "!schema/skip/**"]],
    [
      "listed in another order",
      ["schema/z.graphql", "schema/nested/*.graphql", "!schema/skip/**"],
    ],
    ["as a folder", "schema"],
  ])("is unchanged for several schema files %s", async (_, location) => {
    const { loadSchema } = await import("@graphql-tools/load");
    const { GraphQLFileLoader } =
      await import("@graphql-tools/graphql-file-loader");
    await mkdir(join(repo, "schema", "nested"), { recursive: true });
    await mkdir(join(repo, "schema", "skip"));
    await writeFile(
      join(repo, "schema", "z.graphql"),
      "type Query { z: Z } type Z { z: Int }",
    );
    await writeFile(
      join(repo, "schema", "nested", "a.graphql"),
      "extend type Query { a: A } type A { a: Int }",
    );
    if (location !== "schema") {
      await writeFile(join(repo, "schema", "skip", "s.graphql"), "type S {");
    }
    git("add", ".");
    git("commit", "-qm", "files");
    const pointers = [location].flat().map((pointer) => {
      return pointer.startsWith("!")
        ? `!${join(repo, pointer.slice(1))}`
        : join(repo, pointer);
    });
    const current = await loadSchema(pointers, {
      loaders: [new GraphQLFileLoader()],
    });

    await expect(
      run(current, options("main", location)),
    ).resolves.toStrictEqual({ changes: [], isChanged: false });
  });

  describe("with the printed schema of another diff module", () => {
    const printed = (): string => {
      return join(refDir, "schema.graphql");
    };

    const generatedWith = async (
      schema: typeof base,
      method: string,
    ): Promise<void> => {
      const diffModule = await import("@graphql-markdown/diff");
      await diffModule.updateSchemaReference(schema, refDir, method);
    };

    test("is a record on its own", async () => {
      await generatedWith(changed, "SCHEMA-DIFF");

      await expect(run(changed, options("missing"))).resolves.toStrictEqual({
        changes: [],
        isChanged: false,
      });
      const result = await run(base);
      expect(result).toStrictEqual({ changes: undefined, isChanged: true });
    });

    test("is changed when it differs from an up to date hash", async () => {
      await updateSchemaReference(base, refDir, METHOD);
      await generatedWith(changed, "SCHEMA-DIFF");

      await expect(run(base)).resolves.toStrictEqual({
        changes: undefined,
        isChanged: true,
      });
    });

    test("is changed when the hash differs from an up to date one", async () => {
      await updateSchemaReference(changed, refDir, METHOD);
      await generatedWith(base, "SCHEMA-DIFF");

      await expect(run(base)).resolves.toStrictEqual({
        changes: undefined,
        isChanged: true,
      });
    });

    test("is rewritten with the record", async () => {
      await generatedWith(changed, "SCHEMA-DIFF");
      await updateSchemaReference(base, refDir, METHOD);

      await expect(readFile(printed(), "utf8")).resolves.toContain("a: Int");
      await expect(readFile(printed(), "utf8")).resolves.not.toContain("b:");
      await expect(run(base)).resolves.toStrictEqual({
        changes: [],
        isChanged: false,
      });
    });

    test("is never created", async () => {
      await updateSchemaReference(base, refDir, METHOD);

      await expect(readdir(refDir)).resolves.toStrictEqual([".schema"]);
    });

    test("is changed with one warning when it cannot be read", async () => {
      await mkdir(printed());

      await expect(run(base)).resolves.toStrictEqual({
        changes: undefined,
        isChanged: true,
      });
      expect(warnings()).toHaveLength(1);
    });
  });

  describe("unreadable ref", () => {
    const expectOneWarning = async (
      moduleOptions: Record<string, unknown>,
      reason: string,
    ): Promise<void> => {
      await expect(run(base, moduleOptions)).resolves.toStrictEqual({
        changes: undefined,
        isChanged: true,
      });
      expect(warnings()).toStrictEqual([
        expect.stringContaining(
          `Cannot compare the schema with "${String(moduleOptions.ref)}": ${reason}`,
        ),
      ]);
      expect(warnings()[0]).toMatch(/\. The documentation is regenerated\.$/);
      expect(warnings()[0]).not.toContain(root);
      await expect(readdir(join(root, "scratch"))).resolves.toStrictEqual([]);
    };

    test("outside a git repository", async () => {
      vi.spyOn(process, "cwd").mockReturnValue(refDir);

      await expectOneWarning(
        options(),
        "the working directory is not inside a git repository",
      );
    });

    test("unknown ref", async () => {
      await expectOneWarning(
        options("missing"),
        "it is not a branch, tag or commit",
      );
    });

    test("schema path outside the repository", async () => {
      await expectOneWarning(
        options("main", "../schema.graphql"),
        "a schema path is outside the git repository",
      );
    });

    test.each([["other.graphql"], [[]]])(
      "no schema file under %j",
      async (location) => {
        await expectOneWarning(
          options("main", location),
          "there is no GraphQL SDL file",
        );
      },
    );

    test("schema file over the size limit", async () => {
      await commit(`${BASE_SDL}\n#${"x".repeat(10_485_760)}`);

      await expectOneWarning(
        options(),
        'the schema file "schema.graphql" is larger than 10485760 bytes',
      );
    });

    test.each([
      ["alone", ["schema.json"]],
      ["next to SDL files", ["*.graphql", "*.json"]],
    ])("deleted schema file that is not SDL, %s", async (_, location) => {
      await writeFile(join(repo, "schema.json"), '{"__schema":{}}');
      git("add", ".");
      git("commit", "-qm", "json");
      await rm(join(repo, "schema.json"));

      await expectOneWarning(
        options("main", location),
        'the schema file "schema.json" is not a GraphQL SDL file and changed since this ref',
      );
    });

    test.each([
      [
        "edited",
        "schema.json",
        async (file: string) => {
          await writeFile(file, '{"__schema":null}');
        },
      ],
      [
        "deleted",
        "schema.tsx",
        async (file: string) => {
          await rm(file);
        },
      ],
    ])("%s %s next to SDL files", async (_, name, change) => {
      await writeFile(join(repo, name), '{"__schema":{}}');
      git("add", ".");
      git("commit", "-qm", "other");
      await change(join(repo, name));

      await expectOneWarning(
        options("main", ["*.graphql", "*.{json,tsx}"]),
        `the schema file "${name}" is not a GraphQL SDL file and changed since this ref`,
      );
    });

    test("invalid schema, with the scratch folder removed", async () => {
      await commit("type Query {");

      await expectOneWarning(options(), "the schema at this ref is invalid (");
    });
  });

  test("ignores the files of a schema folder without a schema", async () => {
    await mkdir(join(repo, "api"));
    await writeFile(join(repo, "api", "schema.graphql"), BASE_SDL);
    await writeFile(join(repo, "api", "README.md"), "# API");
    await writeFile(join(repo, "api", "LICENSE"), "MIT");
    git("add", ".");
    git("commit", "-qm", "api");

    await expect(run(base, options("main", "api"))).resolves.toStrictEqual({
      changes: [],
      isChanged: false,
    });
  });

  test("ignores the unchanged non-SDL files of a schema folder", async () => {
    await mkdir(join(repo, "api"));
    await writeFile(join(repo, "api", "schema.graphql"), BASE_SDL);
    await writeFile(join(repo, "api", "package.json"), "{}");
    await writeFile(join(repo, "api", "index.ts"), "export {};");
    git("add", ".");
    git("commit", "-qm", "api");

    await expect(run(base, options("main", "api"))).resolves.toStrictEqual({
      changes: [],
      isChanged: false,
    });
    expect(warnings()).toStrictEqual([]);
  });

  test("removes the scratch folder after a comparison", async () => {
    await run(changed);

    await expect(readdir(join(root, "scratch"))).resolves.toStrictEqual([]);
  });

  test("exports the schema hash", () => {
    expect(getSchemaHash(base)).not.toBe(getSchemaHash(changed));
  });
});

describe("validateOptions", () => {
  const valid = { ref: "origin/main", schemaLocation: "schema.graphql" };

  test("accepts core's options", () => {
    expect(() => {
      validateOptions(METHOD, {
        ...valid,
        isDefaultTmpDir: undefined,
        quiet: true,
      });
    }).not.toThrow();
  });

  test.each<[string, string, Record<string, unknown> | undefined, string]>([
    ["another method", "SCHEMA-HASH", valid, "only supports"],
    ["no options", METHOD, undefined, 'requires the option "ref"'],
    ["no ref", METHOD, { ...valid, ref: undefined }, "requires the option"],
    ["a number ref", METHOD, { ...valid, ref: 1 }, "requires the option"],
    ["an empty ref", METHOD, { ...valid, ref: "" }, "is not a valid"],
    ["an unsafe ref", METHOD, { ...valid, ref: "a/../b" }, "is not a valid"],
    ["an unknown option", METHOD, { ...valid, rules: [] }, '"rules"'],
    ["no schema location", METHOD, { ref: "main" }, "update @graphql-markdown"],
  ])("refuses %s", (_, method, moduleOptions, message) => {
    expect(() => {
      validateOptions(method, moduleOptions);
    }).toThrow(message);
  });

  test.each([
    ["a URL", "https://user:secret@example.com/graphql?token=x"],
    [
      "a URL among files",
      ["a.graphql", "https://user:secret@example.com/graphql"],
    ],
    ["a pointer object", { "https://user:secret@example.com/graphql": {} }],
  ])("refuses %s, showing its origin only", (_, schemaLocation) => {
    expect(() => {
      validateOptions(METHOD, { ...valid, schemaLocation });
    }).toThrow(
      'only supports schema files committed to the repository, got the URL "https://example.com". Use "@graphql-markdown/diff" for remote schemas.',
    );
  });
});
