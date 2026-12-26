/**
 * Custom folder names of the `api` hierarchy: the links of the pages must point
 * to the written files.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

import type {
  ApiGroupOverrideType,
  CategorySortFn,
} from "@graphql-markdown/types";

import { generateDocFromSchema } from "../../src/generator";
import { DEFAULT_OPTIONS } from "../../src/config";
import { resetEvents } from "../../src/events/emitter";

const schema = buildSchema(`
  directive @doc(category: String) on OBJECT
  type Project @doc(category: "Alpha") { id: ID, role: Role }
  enum Role { ADMIN }
  input Filter { name: String }
  type Query { project(filter: Filter): Project }
`);

const BASE_PATH = "/schema/";

// A changelog page linking to a schema entity, with core's own link resolver
vi.mock("@graphql-markdown/changelog", () => {
  return {
    generateChangelogResult: async () => {
      return { entries: [], source: "snapshot" };
    },
    renderChangelogPage: (
      _entries: unknown,
      options: { resolveLink: (name: string) => string | undefined },
    ) => {
      return `[Role](${options.resolveLink("Role")})`;
    },
  };
});

describe("generation with custom api folder names", () => {
  let dir: string;

  beforeEach(() => {
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    dir = mkdtempSync(join(tmpdir(), "gqlmd-api-folders-"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetEvents();
    rmSync(dir, { recursive: true, force: true });
  });

  const generate = async (
    api: ApiGroupOverrideType,
    categorySort: CategorySortFn | "natural" | undefined,
    grouped: boolean,
  ): Promise<{ pages: string[]; brokenLinks: string[] }> => {
    const outputDir = join(dir, "docs");
    resetEvents();
    rmSync(outputDir, { recursive: true, force: true });
    await generateDocFromSchema({
      baseURL: "schema",
      schemaLocation: "schema.graphql",
      preloadedSchema: schema,
      outputDir,
      tmpDir: join(dir, "tmp"),
      linkRoot: "/",
      diffMethod: "FORCE",
      changelog: { source: "snapshot" },
      docOptions: { ...DEFAULT_OPTIONS.docOptions, categorySort },
      printTypeOptions: {
        ...DEFAULT_OPTIONS.printTypeOptions,
        hierarchy: { api: { ...api } },
      },
      ...(grouped
        ? {
            groupByDirective: {
              directive: "doc",
              field: "category",
              fallback: "Common",
            },
          }
        : {}),
    });

    const pages = readdirSync(outputDir, { recursive: true, encoding: "utf8" })
      .filter((file) => {
        return file.endsWith(".md");
      })
      .map((file) => {
        return file.replaceAll("\\", "/").slice(0, -".md".length);
      });
    const links = pages.flatMap((page) => {
      const content = readFileSync(join(outputDir, `${page}.md`), "utf8");
      return [...content.matchAll(/\]\((\/schema\/[^)#]+)/g)].map(
        ([, link]) => {
          return link.slice(BASE_PATH.length);
        },
      );
    });
    expect(links.length).toBeGreaterThan(0);

    return {
      pages,
      brokenLinks: links.filter((link) => {
        return !pages.includes(link);
      }),
    };
  };

  test.each([
    { api: { operations: "My Ops", types: "My Types" }, grouped: false },
    { api: { operations: "My Ops", types: "My Types" }, grouped: true },
    { api: { operations: "api" }, grouped: false },
    { api: { operations: "ref", types: "ref" }, grouped: false },
  ])("links to the written pages with $api", async ({ api, grouped }) => {
    for (const categorySort of [undefined, "natural"] as const) {
      const { brokenLinks } = await generate(api, categorySort, grouped);

      expect(brokenLinks).toStrictEqual([]);
    }
  });

  test.each([
    { api: { operations: "zzz", types: "aaa" }, grouped: false },
    { api: { operations: "objects", types: "queries" }, grouped: true },
  ])("orders $api like the default folders", async ({ api, grouped }) => {
    const byDefault = await generate({}, "natural", grouped);
    rmSync(join(dir, "docs"), { recursive: true, force: true });
    const custom = await generate(api, "natural", grouped);

    const renamed = byDefault.pages.map((page) => {
      return page
        .replace(/(\d\d-)operations\//, `$1${api.operations}/`)
        .replace(/(\d\d-)types\//, `$1${api.types}/`);
    });
    expect(custom.pages.toSorted()).toStrictEqual(renamed.toSorted());
    expect(custom.brokenLinks).toStrictEqual([]);
  });
});
