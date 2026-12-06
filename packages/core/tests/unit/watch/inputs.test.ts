import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { resolveWatchInputs } from "../../../src/watch/inputs";

describe("resolveWatchInputs", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "gqlmd-inputs-"));
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    mkdirSync(join(dir, "schemas"));
    writeFileSync(join(dir, "schema.graphql"), "type Query { a: String }");
    writeFileSync(join(dir, "home.md"), "# Home");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  test("marks only globs that reach below their base as recursive", () => {
    const inputs = resolveWatchInputs({
      schemaLocation: ["schemas/*.graphql", "schemas/*/x.graphql"],
    });
    expect(
      inputs.globs.map((glob) => {
        return glob.recursive;
      }),
    ).toStrictEqual([false, true]);
  });

  test("classifies schema pointers", () => {
    const inputs = resolveWatchInputs({
      schemaLocation: [
        "./schema.graphql",
        "./missing.graphql",
        "schemas/**/*.graphql",
        "https://x.test/graphql",
        "github:o/r#main:schema.graphql",
        "git:o/r",
        "custom:thing",
        "./schema.ts",
      ],
    });
    expect(inputs.files).toEqual([{ path: join(dir, "schema.graphql") }]);
    expect(inputs.globs).toEqual([
      {
        base: resolve("schemas"),
        pattern: "schemas/**/*.graphql",
        extension: ".graphql",
        recursive: true,
      },
    ]);
    expect(
      inputs.polled.map((p) => {
        return p.kind;
      }),
    ).toEqual(["url", "github", "git", "other"]);
    expect(inputs.restart).toEqual([resolve("./schema.ts")]);
  });

  test("accepts object pointers", () => {
    const inputs = resolveWatchInputs({
      schemaLocation: { "https://x.test/graphql": { headers: {} } },
    });
    expect(inputs.polled).toEqual([
      { kind: "url", pointer: "https://x.test/graphql" },
    ]);
  });

  test("handles homepage, config file, formatter and loaders", () => {
    const inputs = resolveWatchInputs(
      {
        homepageLocation: "./home.md",
        formatter: "./my-formatter.mjs",
        loaders: {
          UrlLoader: "@graphql-tools/url-loader",
          Custom: { module: "../loader.js" },
        },
      },
      {
        configFilepath: join(dir, ".graphqlrc.yml"),
        extraRestartPaths: ["x.js"],
      },
    );
    const files = inputs.files.map((f) => {
      return f.path;
    });
    expect(files).toContain(resolve("home.md"));
    expect(files).toContain(join(dir, ".graphqlrc.yml"));
    expect(inputs.restart).toEqual([
      resolve("my-formatter.mjs"),
      resolve(dir, "../loader.js"),
      resolve("x.js"),
    ]);
  });

  test("a code GraphQL Config file requires a restart; symbols and packages are ignored", () => {
    const inputs = resolveWatchInputs(
      {
        homepageLocation: Symbol("asset"),
        formatter: "@graphql-markdown/docusaurus",
      },
      { configFilepath: join(dir, "graphql.config.ts") },
    );
    expect(inputs.files).toEqual([]);
    expect(inputs.restart).toEqual([join(dir, "graphql.config.ts")]);
  });

  test("returns the exclusion list", () => {
    const inputs = resolveWatchInputs({
      outputDir: "out/docs",
      tmpDir: ".tmp",
    });
    expect(inputs.exclude).toEqual([
      "node_modules",
      ".git",
      resolve("out/docs"),
      resolve(".tmp"),
    ]);
  });
});
