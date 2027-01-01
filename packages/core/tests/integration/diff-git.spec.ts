/**
 * `@graphql-markdown/diff-git` as a diff module, with real repositories and
 * real generation.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { GeneratorOptions, PackageName } from "@graphql-markdown/types";

import { generateDocFromSchema } from "../../src/generator";
import { DEFAULT_OPTIONS } from "../../src/config";
import { resetEvents } from "../../src/events/emitter";

const BASE_SDL = "type Query { a: ID }";
const CHANGED_SDL = "type Query { a: ID b: ID }";

const diffMethod = {
  module: "@graphql-markdown/diff-git",
  method: "SCHEMA-DIFF",
  options: { ref: "main" },
};

describe("generation with @graphql-markdown/diff-git", () => {
  let dir: string;

  const git = (...args: string[]): void => {
    execFileSync("git", args, {
      cwd: dir,
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.com",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.com",
      },
    });
  };

  const edit = (sdl: string): void => {
    writeFileSync(join(dir, "schema.graphql"), sdl);
  };

  const generate = async (
    overrides: Partial<GeneratorOptions> = {},
  ): ReturnType<typeof generateDocFromSchema> => {
    resetEvents();
    return generateDocFromSchema({
      baseURL: "api",
      schemaLocation: join(dir, "schema.graphql"),
      outputDir: join(dir, "docs"),
      tmpDir: join(dir, "tmp"),
      linkRoot: "/",
      loaders: {
        GraphQLFileLoader: "@graphql-tools/graphql-file-loader" as PackageName,
      },
      diffMethod,
      docOptions: DEFAULT_OPTIONS.docOptions,
      printTypeOptions: DEFAULT_OPTIONS.printTypeOptions,
      ...overrides,
    });
  };

  /** Documentation committed or cached, but no record: a new CI checkout. */
  const freshCheckout = async (): Promise<void> => {
    await generate();
    rmSync(join(dir, "tmp"), { recursive: true, force: true });
  };

  const warnings = (): string[] => {
    return vi.mocked(globalThis.console.warn).mock.calls.map((call) => {
      return call.join(" ");
    });
  };

  beforeEach(() => {
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
    dir = realpathSync(mkdtempSync(join(tmpdir(), "gqlmd-diff-git-")));
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    git("init", "-q", "-b", "main");
    edit(BASE_SDL);
    git("add", "schema.graphql");
    git("commit", "-qm", "schema");
    git("checkout", "-q", "-b", "feature");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetEvents();
    rmSync(dir, { recursive: true, force: true });
  });

  test("skips a fresh checkout equal to the ref", async () => {
    await freshCheckout();

    await expect(generate()).resolves.toMatchObject({ skipped: true });
    expect(warnings()).toStrictEqual([]);
  });

  test("generates once for a schema changed against the ref", async () => {
    await freshCheckout();
    edit(CHANGED_SDL);

    await expect(generate()).resolves.toMatchObject({ skipped: false });
    await expect(generate()).resolves.toMatchObject({ skipped: true });
  });

  test("generates again once an edit is undone", async () => {
    await freshCheckout();
    edit(CHANGED_SDL);
    await generate();
    edit(BASE_SDL);

    await expect(generate()).resolves.toMatchObject({ skipped: false });
    await expect(generate()).resolves.toMatchObject({ skipped: true });
  });

  test("generates once for fields reordered against the ref", async () => {
    edit("type Query { a: ID b: ID }");
    git("commit", "-qam", "fields");
    git("branch", "-q", "-f", "main");
    await freshCheckout();
    edit("type Query { b: ID a: ID }");

    await expect(generate()).resolves.toMatchObject({ skipped: false });
    await expect(generate()).resolves.toMatchObject({ skipped: true });
  });

  test("generates again after a switch from @graphql-markdown/diff", async () => {
    edit(CHANGED_SDL);
    await generate({
      diffMethod: {
        module: "@graphql-markdown/diff",
        method: "SCHEMA-DIFF",
      },
    });
    edit(BASE_SDL);

    await expect(generate()).resolves.toMatchObject({ skipped: false });
    await expect(generate()).resolves.toMatchObject({ skipped: true });
  });

  test("generates with one warning when the ref is missing", async () => {
    await freshCheckout();
    git("branch", "-q", "-D", "main");
    vi.mocked(globalThis.console.warn).mockClear();

    await expect(generate()).resolves.toMatchObject({ skipped: false });
    expect(warnings()).toStrictEqual([
      expect.stringContaining('Cannot compare the schema with "main"'),
    ]);
  });

  test("refuses a remote schema", async () => {
    const { buildSchema } = await import("graphql");

    await expect(
      generate({
        schemaLocation: "https://example.com/graphql",
        preloadedSchema: buildSchema(BASE_SDL),
      }),
    ).rejects.toThrow("only supports schema files committed");
  });

  test("is not a changelog diff module", async () => {
    await generate({
      changelog: { source: "snapshot", diff: diffMethod },
    });

    expect(warnings()).toStrictEqual([
      expect.stringContaining("does not export a 'compareSchemas' function"),
    ]);
  });
});
