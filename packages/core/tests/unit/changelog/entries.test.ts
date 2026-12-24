import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
  ChangelogConfig,
  DiffMethodConfig,
  GraphQLSchema,
} from "@graphql-markdown/types";

import * as Logger from "@graphql-markdown/logger";

import { loadChangelogModule } from "../../../src/changelog/loader";
import { DiffModuleLoadError } from "../../../src/diff/errors";
import {
  loadChangelogDiffModule,
  loadChangelogEntries,
  warnChangelogFailure,
} from "../../../src/changelog/entries";

vi.mock("../../../src/changelog/loader", () => {
  return { loadChangelogModule: vi.fn() };
});

/** Virtual mock of the diff package exporting ONLY `compareSchemas`. */
vi.mock("@graphql-markdown/diff", () => {
  return { compareSchemas: vi.fn() };
});

// Loading the real package is slow enough to make the test fail at random.
vi.mock("@graphql-markdown/helpers", () => {
  return { compareSchemas: undefined };
});

/** Virtually mocked package used as a diff module WITHOUT `compareSchemas`. */
const MODULE_WITHOUT_COMPARE_SCHEMAS = "@graphql-markdown/helpers" as const;

const diffConfig: DiffMethodConfig = {
  module: "@graphql-markdown/diff",
  method: "SCHEMA-DIFF",
};

const loadOptions = {
  config: {} as ChangelogConfig,
  schema: {} as GraphQLSchema,
  schemaLocation: "schema.graphql",
  tmpDir: "/tmp/cache",
  isDefaultTmpDir: true,
  cwd: "/project",
  trusted: true,
  instanceId: "default",
};

const entries = [{ ref: "v1", date: "2026-01-01", changes: [] }];

describe("loadChangelogEntries()", () => {
  const generateChangelogResult = vi.fn();
  const onReleaseInfo = vi.fn();

  beforeEach(() => {
    generateChangelogResult.mockReset();
    onReleaseInfo.mockReset();
    vi.mocked(loadChangelogModule).mockReset();
  });

  test("returns undefined when the package is not installed", async () => {
    expect.hasAssertions();

    vi.mocked(loadChangelogModule).mockResolvedValue(undefined);

    await expect(loadChangelogEntries(loadOptions)).resolves.toBeUndefined();
  });

  test("returns the entries with the runtime options", async () => {
    expect.hasAssertions();

    generateChangelogResult.mockResolvedValue({
      entries,
      latestRelease: "v1",
      source: "git",
    });
    vi.mocked(loadChangelogModule).mockResolvedValue({
      generateChangelogResult,
    });

    await expect(
      loadChangelogEntries({ ...loadOptions, onReleaseInfo }),
    ).resolves.toBe(entries);
    expect(onReleaseInfo).toHaveBeenCalledWith({
      latestRelease: "v1",
      source: "git",
    });
    expect(generateChangelogResult).toHaveBeenCalledWith(
      loadOptions.config,
      loadOptions.schema,
      "schema.graphql",
      "/tmp/cache",
      null,
      {
        cwd: "/project",
        trusted: true,
        isDefaultTmpDir: true,
        instanceId: "default",
      },
    );
  });

  test("returns undefined when loading the entries fails", async () => {
    expect.hasAssertions();

    generateChangelogResult.mockRejectedValue(new Error("git failed"));
    vi.mocked(loadChangelogModule).mockResolvedValue({
      generateChangelogResult,
    });

    await expect(loadChangelogEntries(loadOptions)).resolves.toBeUndefined();
  });
});

describe("loadChangelogDiffModule()", () => {
  test("accepts a module exporting only compareSchemas", async () => {
    expect.assertions(1);

    // The `@graphql-markdown/diff` mock of this file exports only
    // `compareSchemas`: no `checkSchemaChanges`. That is valid for the
    // changelog, which never calls `checkSchemaChanges` — the full
    // `loadDiffModule` loader would reject this module.
    const mod = await loadChangelogDiffModule(diffConfig);

    expect(typeof mod.compareSchemas).toBe("function");
  });

  test("resolves a relative module from the given directory", async () => {
    expect.assertions(1);

    const cwd = mkdtempSync(join(tmpdir(), "changelog-diff-"));
    try {
      writeFileSync(
        join(cwd, "diff.mjs"),
        "export const compareSchemas = async () => [];\n",
      );

      const mod = await loadChangelogDiffModule(
        { module: "./diff.mjs", method: "SCHEMA-DIFF" },
        cwd,
      );

      expect(typeof mod.compareSchemas).toBe("function");
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  test("rejects a module without a compareSchemas export", async () => {
    expect.assertions(1);

    await expect(
      loadChangelogDiffModule({
        module: MODULE_WITHOUT_COMPARE_SCHEMAS,
        method: "SCHEMA-DIFF",
      }),
    ).rejects.toThrow(
      `Module '${MODULE_WITHOUT_COMPARE_SCHEMAS}' configured in "changelog.diff" does not export a 'compareSchemas' function: it is not a valid changelog diff module.`,
    );
  });

  test("rejects an unloadable module", async () => {
    expect.assertions(2);

    // The error class lives in `diff-errors`, which is not mocked here.
    const error: unknown = await loadChangelogDiffModule({
      module: "@graphql-markdown/does-not-exist",
      method: "SCHEMA-DIFF",
    }).then(
      () => {
        return undefined;
      },
      (caught: unknown) => {
        return caught;
      },
    );

    expect(error).toBeInstanceOf(DiffModuleLoadError);
    expect((error as Error).message).toContain(
      `Cannot find module '@graphql-markdown/does-not-exist' configured in "changelog.diff"`,
    );
  });

  test("rejects a URL scheme specifier", async () => {
    expect.assertions(1);

    await expect(
      loadChangelogDiffModule({
        module: "https://example.com/diff.js",
        method: "SCHEMA-DIFF",
      }),
    ).rejects.toThrow();
  });
});

describe("warnChangelogFailure()", () => {
  test.each(["disk full", "disk full."])(
    "ends the reason %s with one full stop",
    (message) => {
      const logSpy = vi.spyOn(Logger, "log").mockImplementation(() => {});

      warnChangelogFailure(new Error(message));

      expect(logSpy).toHaveBeenCalledWith(
        "An error occurred while generating the changelog: disk full. The documentation is generated, but the changelog page is not written.",
        "warn",
      );
    },
  );
});
