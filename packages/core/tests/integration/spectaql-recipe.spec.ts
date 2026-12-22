/**
 * Runs the `@spectaql` hook recipe (docs/customize/hooks.md) against the real
 * generator, with real files. It pins the in-place AST change the recipe makes.
 */
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
  ClassName,
  GeneratorOptions,
  PackageName,
} from "@graphql-markdown/types";

import { DEFAULT_OPTIONS, DiffMethod, TypeHierarchy } from "../../src/config";
import { resetEvents } from "../../src/events/emitter";
import { generateDocFromSchema } from "../../src/generator";

const DATA = join(__dirname, "../__data__/spectaql");

const listFiles = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { recursive: true });
  return entries.map((entry) => {
    return entry.split("\\").join("/");
  });
};

describe("@spectaql hook recipe", () => {
  let outputDir: string;
  let files: string[];

  // Pass the category folder too: the `user` query and the `User` type are both `user.mdx`
  const read = async (suffix: string): Promise<string> => {
    const file = files.find((f) => {
      return f.endsWith(suffix);
    });
    if (!file) {
      throw new Error(`No ${suffix} page generated`);
    }
    return readFile(join(outputDir, file), "utf8");
  };

  beforeAll(async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    outputDir = await mkdtemp(join(tmpdir(), "gqlmd-spectaql-"));

    const config: GeneratorOptions = {
      baseURL: "graphql",
      diffMethod: DiffMethod.NONE,
      docOptions: {},
      linkRoot: "docs",
      loaders: {
        ["GraphQLFileLoader" as ClassName]:
          "@graphql-tools/graphql-file-loader" as PackageName,
      },
      metatags: [],
      formatter: join(DATA, "spectaql.mjs") as PackageName,
      onlyDocDirective: [],
      outputDir,
      prettify: false,
      printer: "@graphql-markdown/printer-legacy" as PackageName,
      printTypeOptions: {
        ...DEFAULT_OPTIONS.printTypeOptions,
        hierarchy: TypeHierarchy.ENTITY,
      },
      // The user's schema uses `@spectaql` without defining it
      schemaLocation: [
        join(DATA, "schema.graphql"),
        join(DATA, "spectaql.graphql"),
      ],
      skipDocDirective: [],
      tmpDir: join(outputDir, ".tmp"),
    };

    await generateDocFromSchema(config);
    files = (await listFiles(outputDir)).filter((f) => {
      return !f.startsWith(".tmp");
    });
  });

  afterAll(async () => {
    resetEvents();
    vi.restoreAllMocks();
    await rm(outputDir, { recursive: true, force: true });
  });

  test("documents the visible items", () => {
    expect.assertions(3);

    expect(
      files.some((f) => {
        return /user\.mdx?$/.test(f);
      }),
    ).toBe(true);
    expect(
      files.some((f) => {
        return /status\.mdx?$/.test(f);
      }),
    ).toBe(true);
    expect(
      files.some((f) => {
        return /hello\.mdx?$/.test(f);
      }),
    ).toBe(true);
  });

  test("has no page for undocumented types and queries", () => {
    expect.assertions(2);

    expect(
      files.some((f) => {
        return /internal/i.test(f);
      }),
    ).toBe(false);
    expect(
      files.some((f) => {
        return /secret-?query/i.test(f);
      }),
    ).toBe(false);
  });

  test("hides undocumented fields and enum values, and unlinks hidden types", async () => {
    expect.assertions(5);

    const user = await read("objects/user.mdx");
    expect(user).toContain("User.<b>name</b>");
    expect(user).not.toContain("legacyId");
    // a field of a hidden type stays, but its link is `#`
    expect(user).toContain("](#internal)");

    const status = await read("enums/status.mdx");
    expect(status).toContain("ACTIVE");
    expect(status).not.toContain("RETIRED");
  });

  test("renders example and examples", async () => {
    expect.assertions(2);

    expect(await read("queries/hello.mdx")).toContain("Hello world");
    expect(await read("objects/user.mdx")).toContain('"name": "Ada"');
  });

  test("does not document the helper directives and input", () => {
    expect.assertions(3);

    expect(
      files.some((f) => {
        return /spectaql/i.test(f);
      }),
    ).toBe(false);
    expect(
      files.some((f) => {
        return /gqlmd-?hidden/i.test(f);
      }),
    ).toBe(false);
    expect(
      files.some((f) => {
        return /option/i.test(f);
      }),
    ).toBe(false);
  });

  test("leaves no empty category", () => {
    expect.assertions(1);

    const folders = files.filter((f) => {
      return !/\.mdx?$/.test(f);
    });
    const empty = folders.filter((folder) => {
      return !files.some((f) => {
        return f.startsWith(`${folder}/`) && /\.mdx?$/.test(f);
      });
    });
    expect(empty).toStrictEqual([]);
  });

  test("is shown verbatim in the hooks documentation", async () => {
    expect.assertions(2);

    const docs = await readFile(
      join(__dirname, "../../../../docs/customize/hooks.md"),
      "utf8",
    );
    for (const file of ["spectaql.mjs", "spectaql.graphql"]) {
      const source = await readFile(join(DATA, file), "utf8");
      expect(docs).toContain(source.trim());
    }
  });
});
