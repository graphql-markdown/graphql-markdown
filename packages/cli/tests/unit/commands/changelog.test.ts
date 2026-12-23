import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import * as core from "@graphql-markdown/core";
import type * as ChangelogPackage from "@graphql-markdown/changelog";
import type * as ChangelogEntries from "@graphql-markdown/core/changelog/entries";
import type {
  GraphQLSchema,
  Options,
  SchemaChange,
} from "@graphql-markdown/types";

import {
  getChangelogCommand,
  runChangelogUpdate,
  type ChangelogCommandDeps,
} from "../../../src/commands/changelog";

// Only `buildConfig` is faked: the diff module loader is core's real one, loaded
// from its own module because the core index imports the mocked graphql package.
vi.mock("@graphql-markdown/core", async () => {
  const { loadChangelogDiffModule } = await vi.importActual<
    typeof ChangelogEntries
  >("@graphql-markdown/core/changelog/entries");
  return { buildConfig: vi.fn(), loadChangelogDiffModule };
});

// The optional `@graphql-markdown/changelog` peer package is aliased to the
// workspace source in tests, so its import would succeed. This mock makes the
// import fail instead, exercising the default loader's install hint. Tests
// that inject their own `loadChangelogModule` never trigger it.
vi.mock("@graphql-markdown/changelog", () => {
  throw new Error("Cannot find package '@graphql-markdown/changelog'");
});

// Same for the schema-reading package: its default loader's error path is
// exercised by the tests that do not inject `loadGraphqlModule`.
vi.mock("@graphql-markdown/graphql", () => {
  throw new Error("Cannot find package '@graphql-markdown/graphql'");
});

// The real `resolveSnapshotDir`, loaded from the aliased workspace
// source with `importActual` (which bypasses the throwing mock above). The
// injected `loadChangelogModule` mocks below expose it so the
// project-directory guard under test is the production one, not a
// reimplementation.
const { resolveSnapshotDir } = await vi.importActual<typeof ChangelogPackage>(
  "@graphql-markdown/changelog",
);

describe("changelog update command", () => {
  let output: string[];
  const write = (message: string): void => {
    output.push(message);
  };

  beforeEach(() => {
    output = [];
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.exitCode = undefined;
  });

  const mockConfig = (config: unknown): void => {
    vi.mocked(core.buildConfig).mockResolvedValue(config as Options);
  };

  test("a non-default instance id uses its own default snapshot directory", async () => {
    mockConfig({ changelog: { source: "snapshot" }, id: "docs-v2" });
    const updateSnapshot = vi.fn().mockResolvedValue({
      ref: "v1",
      date: "2025-01-01",
      changes: [],
    });

    await runChangelogUpdate({ id: "docs-v2" }, undefined, {
      cwd: "/project",
      write,
      loadChangelogModule: async () => {
        return { resolveSnapshotDir, updateSnapshot };
      },
      loadGraphqlModule: async () => {
        return {
          getDocumentLoaders: vi.fn().mockResolvedValue({}),
          loadSchema: vi.fn().mockResolvedValue({}),
        };
      },
    });

    expect(updateSnapshot).toHaveBeenCalledWith(
      expect.anything(),
      resolve("/project", ".graphql-markdown/changelog-docs-v2"),
      null,
      undefined,
    );
  });

  test.each([
    ["explicit", { source: "git" }],
    ["default", {}],
  ])(
    "git source (%s) prints a message and exits cleanly",
    async (_label, changelog) => {
      mockConfig({ changelog });
      const loadChangelogModule = vi.fn();

      await runChangelogUpdate({}, undefined, {
        write,
        loadChangelogModule,
      });

      expect(output.join("\n")).toContain('The changelog source is "git"');
      expect(loadChangelogModule).not.toHaveBeenCalled();
      expect(process.exitCode).toBeUndefined();
    },
  );

  test("snapshot source records a new snapshot entry", async () => {
    mockConfig({
      changelog: { source: "snapshot" },
      loaders: {},
      schemaLocation: "./schema.graphql",
    });
    const schema = { kind: "fake-schema" } as unknown as GraphQLSchema;
    const changes: SchemaChange[] = [
      {
        type: "FIELD_ADDED",
        message: "Field added",
        criticality: { level: "SAFE" },
      },
      {
        type: "TYPE_REMOVED",
        message: "Type removed",
        criticality: { level: "BREAKING" },
      },
    ];
    const updateSnapshot = vi.fn().mockResolvedValue({
      ref: "v1.2.3",
      date: "2025-01-01",
      changes,
    });
    const getDocumentLoaders = vi.fn().mockResolvedValue({ loaders: true });
    const loadSchema = vi.fn().mockResolvedValue(schema);
    const deps: ChangelogCommandDeps = {
      cwd: "/project",
      write,
      loadChangelogModule: async () => {
        return {
          resolveSnapshotDir,
          updateSnapshot,
        };
      },
      loadGraphqlModule: async () => {
        return { getDocumentLoaders, loadSchema };
      },
    };

    await runChangelogUpdate({}, undefined, deps);

    expect(getDocumentLoaders).toHaveBeenCalledWith({});
    expect(loadSchema).toHaveBeenCalledWith("./schema.graphql", {
      loaders: true,
    });
    expect(updateSnapshot).toHaveBeenCalledWith(
      schema,
      resolve("/project", ".graphql-markdown/changelog"),
      null,
      undefined,
    );
    expect(output.join("\n")).toContain(
      'Changelog snapshot updated: "v1.2.3" (2 changes)',
    );
    expect(process.exitCode).toBeUndefined();
  });

  test.each([
    [".. traversal", "../../outside"],
    ["an absolute path", "/outside"],
  ])(
    "rejects a snapshot directory outside the project (%s) from an untrusted config",
    async (_label, file) => {
      expect.assertions(3);

      // No `changelogTrusted`: the configuration is treated as untrusted
      // (e.g. it comes from a `.graphqlrc.yml` data file).
      mockConfig({
        changelog: { source: "snapshot", file },
        loaders: {},
        schemaLocation: "./schema.graphql",
      });
      const updateSnapshot = vi.fn();
      const loadGraphqlModule = vi.fn();

      await expect(
        runChangelogUpdate({}, undefined, {
          cwd: "/project",
          write,
          loadChangelogModule: async () => {
            return {
              resolveSnapshotDir,
              updateSnapshot,
            };
          },
          loadGraphqlModule,
        }),
      ).rejects.toThrow(/must stay inside the project directory/);

      // Rejected before any schema load or snapshot write.
      expect(loadGraphqlModule).not.toHaveBeenCalled();
      expect(updateSnapshot).not.toHaveBeenCalled();
    },
  );

  test("rejects a symlinked snapshot directory leaving the project from an untrusted config", async () => {
    expect.assertions(2);

    const root = mkdtempSync(join(tmpdir(), "changelog-cmd-link-"));
    try {
      const project = join(root, "project");
      const outside = join(root, "outside");
      mkdirSync(project);
      mkdirSync(outside);
      symlinkSync(outside, join(project, "link"));
      mockConfig({
        changelog: { source: "snapshot", file: "link/changelog" },
        loaders: {},
        schemaLocation: "./schema.graphql",
      });
      const updateSnapshot = vi.fn();

      await expect(
        runChangelogUpdate({}, undefined, {
          cwd: project,
          write,
          loadChangelogModule: async () => {
            return {
              resolveSnapshotDir,
              updateSnapshot,
            };
          },
          loadGraphqlModule: vi.fn(),
        }),
      ).rejects.toThrow(/must stay inside the project directory/);
      expect(updateSnapshot).not.toHaveBeenCalled();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test.each([
    ["dangling folder", "../../nowhere", ".graphql-markdown/changelog"],
    ["dangling parent", "../nowhere", ".graphql-markdown"],
    ["loop", "changelog", ".graphql-markdown/changelog"],
  ])(
    "rejects a default snapshot directory behind a %s",
    async (_label, target, path) => {
      const project = mkdtempSync(join(tmpdir(), "changelog-cmd-dangling-"));
      try {
        mkdirSync(dirname(join(project, path)), { recursive: true });
        symlinkSync(target, join(project, path));
        mockConfig({
          changelog: { source: "snapshot" },
          changelogTrusted: true,
        });
        const updateSnapshot = vi.fn();

        await expect(
          runChangelogUpdate({}, undefined, {
            cwd: project,
            write,
            loadChangelogModule: async () => {
              return { resolveSnapshotDir, updateSnapshot };
            },
          }),
        ).rejects.toThrow("Replace the link by a folder");
        expect(updateSnapshot).not.toHaveBeenCalled();
      } finally {
        rmSync(project, { recursive: true, force: true });
      }
    },
  );

  test("writes to the directory returned by the last check", async () => {
    mockConfig({ changelog: { source: "snapshot" }, loaders: {} });
    const updateSnapshot = vi
      .fn()
      .mockResolvedValue({ ref: "v1", date: "2025-01-01", changes: [] });

    await runChangelogUpdate({}, undefined, {
      cwd: "/project",
      write,
      loadChangelogModule: async () => {
        return {
          resolveSnapshotDir: vi
            .fn()
            .mockResolvedValueOnce("/project/first")
            .mockResolvedValueOnce("/project/checked"),
          updateSnapshot,
        };
      },
      loadGraphqlModule: async () => {
        return {
          getDocumentLoaders: vi.fn().mockResolvedValue({}),
          loadSchema: vi.fn().mockResolvedValue({}),
        };
      },
    });

    expect(updateSnapshot).toHaveBeenCalledWith(
      expect.anything(),
      "/project/checked",
      null,
      undefined,
    );
    expect(output.join("\n")).toContain('written to "/project/checked"');
  });

  test("checks the snapshot directory again just before writing", async () => {
    const project = mkdtempSync(join(tmpdir(), "changelog-cmd-late-"));
    try {
      mockConfig({ changelog: { source: "snapshot" }, loaders: {} });
      const updateSnapshot = vi.fn();

      await expect(
        runChangelogUpdate({}, undefined, {
          cwd: project,
          write,
          loadChangelogModule: async () => {
            return { resolveSnapshotDir, updateSnapshot };
          },
          loadGraphqlModule: async () => {
            return {
              getDocumentLoaders: vi.fn().mockResolvedValue({}),
              // The folder becomes a link while the schema loads.
              loadSchema: vi.fn(async () => {
                symlinkSync(tmpdir(), join(project, ".graphql-markdown"));
                return {} as GraphQLSchema;
              }),
            };
          },
        }),
      ).rejects.toThrow("Replace the link by a folder");
      expect(updateSnapshot).not.toHaveBeenCalled();
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  test("allows an out-of-project snapshot directory from a trusted config", async () => {
    expect.assertions(2);

    // `changelogTrusted` set by buildConfig: the changelog option comes from
    // options passed in code, which may point the snapshot directory anywhere.
    mockConfig({
      changelog: { source: "snapshot", file: "/outside" },
      changelogTrusted: true,
      loaders: {},
      schemaLocation: "./schema.graphql",
    });
    const schema = { kind: "fake-schema" } as unknown as GraphQLSchema;
    const updateSnapshot = vi.fn().mockResolvedValue({
      ref: "v1.2.3",
      date: "2025-01-01",
      changes: [],
    });
    const getDocumentLoaders = vi.fn().mockResolvedValue({ loaders: true });
    const loadSchema = vi.fn().mockResolvedValue(schema);

    await runChangelogUpdate({}, undefined, {
      cwd: "/project",
      write,
      loadChangelogModule: async () => {
        return {
          resolveSnapshotDir,
          updateSnapshot,
        };
      },
      loadGraphqlModule: async () => {
        return { getDocumentLoaders, loadSchema };
      },
    });

    expect(updateSnapshot).toHaveBeenCalledWith(
      schema,
      "/outside",
      null,
      undefined,
    );
    expect(process.exitCode).toBeUndefined();
  });

  test("no changelog and no snapshot directory exits 1 with guidance", async () => {
    mockConfig({});
    const cwd = mkdtempSync(join(tmpdir(), "gqlmd-changelog-test-"));
    const updateSnapshot = vi.fn();

    try {
      await runChangelogUpdate({}, undefined, {
        cwd,
        write,
        loadChangelogModule: async () => {
          return {
            resolveSnapshotDir,
            updateSnapshot,
          };
        },
      });
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }

    expect(output.join("\n")).toContain("No changelog is configured");
    expect(output.join("\n")).toContain('changelog: { source: "snapshot" }');
    expect(process.exitCode).toBe(1);
    expect(updateSnapshot).not.toHaveBeenCalled();
  });

  test("missing @graphql-markdown/changelog reports an install hint", async () => {
    mockConfig({ changelog: { source: "snapshot" } });

    await expect(
      runChangelogUpdate({}, undefined, {
        cwd: "/project",
        write,
      }),
    ).rejects.toThrow(/npm install @graphql-markdown\/changelog/);
  });

  test("command reports a load failure on stderr and exits 1", async () => {
    mockConfig({ changelog: { source: "snapshot" } });
    const command = getChangelogCommand({}, undefined, {
      cwd: "/project",
      write,
    });

    await command.parseAsync(["node", "changelog", "update"], {
      from: "node",
    });

    expect(output.join("\n")).toContain("Error:");
    expect(output.join("\n")).toContain(
      "npm install @graphql-markdown/changelog",
    );
    expect(process.exitCode).toBe(1);
  });

  test("reports that nothing was written when the schema is unchanged", async () => {
    mockConfig({
      changelog: { source: "snapshot" },
      loaders: {},
      schemaLocation: "./schema.graphql",
    });
    const deps: ChangelogCommandDeps = {
      cwd: "/project",
      write,
      loadChangelogModule: async () => {
        return {
          resolveSnapshotDir,
          updateSnapshot: vi
            .fn()
            .mockResolvedValue({ ref: "v1", date: "2025-01-01", changes: [] }),
        };
      },
      loadGraphqlModule: async () => {
        return {
          getDocumentLoaders: vi.fn().mockResolvedValue({}),
          loadSchema: vi.fn().mockResolvedValue({}),
        };
      },
    };
    await runChangelogUpdate({}, undefined, deps);
    expect(output.join("\n")).toContain('No schema changes since "v1"');
    expect(output.join("\n")).not.toContain("snapshot updated");
  });

  describe("diff module and default loaders", () => {
    let cwd: string;
    const schema = { kind: "fake-schema" } as unknown as GraphQLSchema;

    beforeEach(() => {
      cwd = mkdtempSync(join(tmpdir(), "changelog-cmd-"));
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      rmSync(cwd, { recursive: true, force: true });
    });

    const run = async (
      diff: unknown,
      extra: Partial<ChangelogCommandDeps> = {},
    ): Promise<void> => {
      mockConfig({
        changelog: { source: "snapshot", diff },
        changelogTrusted: true,
        loaders: {},
        schemaLocation: "./schema.graphql",
      });
      const updateSnapshot = vi
        .fn()
        .mockResolvedValue({ ref: "v1", date: "2025-01-01", changes: [] });
      await runChangelogUpdate({}, undefined, {
        cwd,
        write,
        loadChangelogModule: async () => {
          return {
            resolveSnapshotDir,
            updateSnapshot,
          };
        },
        loadGraphqlModule: async () => {
          return {
            getDocumentLoaders: vi.fn().mockResolvedValue({}),
            loadSchema: vi.fn().mockResolvedValue(schema),
          };
        },
        ...extra,
      });
    };

    test("loads a relative diff module from the project directory, not process.cwd()", async () => {
      writeFileSync(
        join(cwd, "diff.mjs"),
        "export const compareSchemas = async () => [];\n",
      );
      expect(cwd).not.toBe(process.cwd());
      await run({ module: "./diff.mjs", method: "compareSchemas" });
      expect(output.join("\n")).toContain("No schema changes since");
    });

    test("reports a diff module that cannot be found", async () => {
      await expect(
        run({ module: "./missing.mjs", method: "compareSchemas" }),
      ).rejects.toThrow(
        `Cannot find module './missing.mjs' configured in "changelog.diff"`,
      );
    });

    test("rejects a diff module without compareSchemas", async () => {
      writeFileSync(join(cwd, "bad.mjs"), "export const other = 1;\n");
      await expect(
        run({ module: "./bad.mjs", method: "compareSchemas" }),
      ).rejects.toThrow("does not export a 'compareSchemas' function");
    });

    test("rejects a URL scheme in the diff module specifier", async () => {
      await expect(
        run({ module: "https://example.com/diff.js", method: "x" }),
      ).rejects.toThrow('the "https:" URL scheme is not allowed');
    });

    test("rejects whitespace around the diff module specifier", async () => {
      await expect(run({ module: " ./diff.mjs", method: "x" })).rejects.toThrow(
        "leading or trailing whitespace",
      );
    });

    test("explains a schema package that cannot be loaded", async () => {
      await expect(
        run(undefined, { loadGraphqlModule: undefined }),
      ).rejects.toThrow('Cannot load module "@graphql-markdown/graphql"');
    });

    test.each([
      [
        "diff module",
        { module: "missing-diff", method: "x" },
        "npm:missing-diff",
      ],
      ["schema package", undefined, "jsr:@graphql-markdown/graphql"],
    ])("prefixes the %s specifier on Deno", async (_label, diff, specifier) => {
      vi.stubGlobal("Deno", {});
      await expect(
        run(diff, {
          ...(diff === undefined ? { loadGraphqlModule: undefined } : {}),
        }),
      ).rejects.toThrow(specifier);
    });

    test("prefixes the changelog package specifier on Deno", async () => {
      vi.stubGlobal("Deno", {});
      mockConfig({ changelog: { source: "snapshot" } });
      await expect(
        runChangelogUpdate({}, undefined, { cwd, write }),
      ).rejects.toThrow("jsr:@graphql-markdown/changelog");
    });

    test("rejects when no document loaders can be built", async () => {
      await expect(
        run(undefined, {
          loadGraphqlModule: async () => {
            return {
              getDocumentLoaders: vi.fn().mockResolvedValue(undefined),
              loadSchema: vi.fn(),
            };
          },
        }),
      ).rejects.toThrow("An error occurred while loading GraphQL loader.");
    });

    test("writes to stderr by default", async () => {
      const stderr = vi
        .spyOn(process.stderr, "write")
        .mockImplementation(() => {
          return true;
        });
      try {
        mockConfig({ changelog: { source: "git" } });
        await runChangelogUpdate({}, undefined, {});
        expect(stderr).toHaveBeenCalledWith(
          expect.stringContaining('The changelog source is "git"'),
        );
      } finally {
        stderr.mockRestore();
      }
    });
  });
});
