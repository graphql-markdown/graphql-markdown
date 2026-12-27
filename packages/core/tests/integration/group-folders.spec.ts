/**
 * `groupByDirective` folders: the links of the pages must point to the written
 * files, whatever the group names.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

import type {
  CategorySortFn,
  TypeHierarchyObjectType,
} from "@graphql-markdown/types";

import { generateDocFromSchema } from "../../src/generator";
import { DEFAULT_OPTIONS } from "../../src/config";
import { resetEvents } from "../../src/events/emitter";

// Spaces, capitals, camelCase, accents, digits, non Latin letters, names of
// category, api and deprecated folders, and two names with the same slug
const GROUPS = [
  "IAM",
  "User management",
  "userManagement",
  "userStuff",
  "Été chaud",
  "3D models",
  "A1 team",
  "2024",
  "Types",
  "objects",
  "operations",
  "queries",
  "deprecated",
  "Deprecated",
  "Пользователи",
];

const schema = buildSchema(`
  directive @doc(category: String) on OBJECT | FIELD_DEFINITION
  ${GROUPS.map((group, index) => {
    const next = (index + 1) % GROUPS.length;
    return `type T${index} @doc(category: "${group}") { next: T${next}, role: Role }`;
  }).join("\n")}
  enum Role { ADMIN }
  type Old { id: ID }
  type AnalyticsQuery { stats: T0 @doc(category: "User management") }
  type Query {
    ${GROUPS.map((group, index) => {
      return `q${index}: T${index} @doc(category: "${group}")`;
    }).join("\n")}
    old: Old @deprecated
    plain: Role
    analytics: AnalyticsQuery
  }
`);

const BASE_PATH = "/schema/";

const reverse: CategorySortFn = (a, b) => {
  return b.localeCompare(a);
};

describe("generation with groupByDirective", () => {
  let dir: string;

  beforeEach(() => {
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    dir = mkdtempSync(join(tmpdir(), "gqlmd-group-folders-"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetEvents();
    rmSync(dir, { recursive: true, force: true });
  });

  test.each<[string, TypeHierarchyObjectType]>([
    ["default api", { api: {} }],
    ["custom api", { api: { operations: "My Ops", types: "My Types" } }],
    ["entity", { entity: {} }],
    ["flat", { flat: {} }],
  ])("links to the written pages with %s hierarchy", async (_, hierarchy) => {
    for (const categorySort of [undefined, "natural", reverse] as const) {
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
        docOptions: { ...DEFAULT_OPTIONS.docOptions, categorySort },
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: "group",
          hierarchy,
        },
        groupByDirective: {
          directive: "doc",
          field: "category",
          fallback: "Common",
        },
      });

      const pages = readdirSync(outputDir, {
        recursive: true,
        encoding: "utf8",
      })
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

      expect(links.length).toBeGreaterThan(GROUPS.length);
      expect(
        links.filter((link) => {
          return !pages.includes(link);
        }),
      ).toStrictEqual([]);
    }
  });
});
