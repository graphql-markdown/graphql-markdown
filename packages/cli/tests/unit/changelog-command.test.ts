import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import * as core from "@graphql-markdown/core";
import type {
  GraphQLSchema,
  Options,
  SchemaChange,
} from "@graphql-markdown/types";

import {
  getChangelogCommand,
  runChangelogUpdate,
  type ChangelogCommandDeps,
} from "../../src/changelog-command";

vi.mock("@graphql-markdown/core", () => {
  return { buildConfig: vi.fn() };
});

// The optional `@graphql-markdown/changelog` peer package is aliased to the
// workspace source in tests, so its import would succeed. This mock makes the
// import fail instead, exercising the default loader's install hint. Tests
// that inject their own `loadChangelogModule` never trigger it.
vi.mock("@graphql-markdown/changelog", () => {
  throw new Error("Cannot find package '@graphql-markdown/changelog'");
});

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
          DEFAULT_SNAPSHOT_DIR: ".graphql-markdown/changelog",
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
            DEFAULT_SNAPSHOT_DIR: "snapshot",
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
});
