/**
 * A change of the custom homepage regenerates, with a diff module and an
 * unchanged schema.
 */
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { GeneratorOptions, PackageName } from "@graphql-markdown/types";

import { generateDocFromSchema } from "../../src/generator";
import { DEFAULT_OPTIONS } from "../../src/config";
import { resetEvents } from "../../src/events/emitter";

describe("generation with a changed homepage", () => {
  let dir: string;
  let homepage: string;

  beforeEach(() => {
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    dir = mkdtempSync(join(tmpdir(), "gqlmd-homepage-"));
    homepage = join(dir, "home.md");
    writeFileSync(homepage, "first");
    writeFileSync(join(dir, "schema.graphql"), "type Query { a: ID }");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetEvents();
    rmSync(dir, { recursive: true, force: true });
  });

  const generate = async (
    homepageLocation: GeneratorOptions["homepageLocation"] = homepage,
    output: string = "docs",
  ): ReturnType<typeof generateDocFromSchema> => {
    resetEvents();
    return generateDocFromSchema({
      baseURL: "api",
      schemaLocation: join(dir, "schema.graphql"),
      outputDir: join(dir, output),
      tmpDir: join(dir, "tmp"),
      linkRoot: "/",
      homepageLocation,
      loaders: {
        GraphQLFileLoader: "@graphql-tools/graphql-file-loader" as PackageName,
      },
      diffMethod: {
        module: "@graphql-markdown/diff",
        method: "SCHEMA-HASH",
      },
      docOptions: DEFAULT_OPTIONS.docOptions,
      printTypeOptions: DEFAULT_OPTIONS.printTypeOptions,
    });
  };

  const page = (): string => {
    return readFileSync(join(dir, "docs", "home.md"), "utf8");
  };

  test("regenerates when only the homepage changed", async () => {
    await generate();
    writeFileSync(homepage, "second");

    await expect(generate()).resolves.toMatchObject({ skipped: false });
    expect(page()).toContain("second");
  });

  test("skips when neither the schema nor the homepage changed", async () => {
    await generate();

    await expect(generate()).resolves.toMatchObject({ skipped: true });
  });

  test("generates once from a reference saved without the homepage", async () => {
    await generate();
    for (const file of readdirSync(join(dir, "tmp"))) {
      if (file.startsWith(".homepage-")) rmSync(join(dir, "tmp", file));
    }

    await expect(generate()).resolves.toMatchObject({ skipped: false });
    await expect(generate()).resolves.toMatchObject({ skipped: true });
  });

  test("keeps one record per output folder in a shared tmpDir", async () => {
    const other = join(dir, "other.md");
    writeFileSync(other, "other");
    await generate();
    await generate(other, "other-docs");

    await expect(generate()).resolves.toMatchObject({ skipped: true });
    await expect(generate(other, "other-docs")).resolves.toMatchObject({
      skipped: true,
    });
  });

  test("generates again while the homepage page could not be written", async () => {
    await generate();
    writeFileSync(homepage, "second");
    // A folder where the page goes makes its write fail.
    rmSync(join(dir, "docs", "home.md"));
    mkdirSync(join(dir, "docs", "home.md"));
    await generate();

    await expect(generate()).resolves.toMatchObject({ skipped: false });
  });

  test("still skips when the homepage file is gone", async () => {
    await generate();
    rmSync(homepage);

    await expect(generate()).resolves.toMatchObject({ skipped: true });
    expect(page()).toContain("first");
  });
});
