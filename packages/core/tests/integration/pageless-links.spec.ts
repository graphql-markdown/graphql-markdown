/**
 * Root and namespace types have no page of their own: the generated pages must
 * not link to one.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

import type { TypeHierarchyObjectType } from "@graphql-markdown/types";

import { generateDocFromSchema } from "../../src/generator";
import { DEFAULT_OPTIONS } from "../../src/config";
import { resetEvents } from "../../src/events/emitter";
import { checkPageLinks } from "../__utils__/dead-links";

const schema = buildSchema(`
  directive @doc(category: String) on OBJECT | FIELD_DEFINITION
  schema { query: MyQuery, mutation: MyMutation, subscription: MySubscription }
  interface Node { id: ID }
  interface Holder { admin: AdminQuery, root: MyQuery }
  union Any = User | AdminQuery | MyQuery
  type AdminQuery implements Node & Holder @doc(category: "Admin") {
    id: ID
    admin: AdminQuery
    root: MyQuery
    users(ref: ID): [User]
    deep: DeepAdminQuery
  }
  type DeepAdminQuery { ping(id: ID): String, me: User }
  type AdminMutation { ban(id: ID): User }
  type AdminSubscription { banned: User }
  type User implements Node @doc(category: "Users") {
    id: ID
    q: AdminQuery!
    root: MyQuery
    m: [MyMutation!]!
    s: MySubscription
    ns(a: Int): AdminMutation
    events: AdminSubscription
    friend: User
    any: Any
  }
  type MyQuery {
    root: MyQuery
    admin: AdminQuery
    user: User @doc(category: "Users")
    any: Any
    holder: Holder
    node: Node
  }
  type MyMutation { admin: AdminMutation, touch: MyQuery }
  type MySubscription { admin: AdminSubscription, onUser: User }
`);

const BASE_PATH = "/schema/";

/** Path of the page of the object type `slug`, whatever the hierarchy. */
const findPage = (outputDir: string, slug: string): string => {
  return readdirSync(outputDir, { recursive: true, encoding: "utf8" }).find(
    (file) => {
      return new RegExp(String.raw`objects[/\\-](.*[/\\])?${slug}\.md$`).test(
        file,
      );
    },
  )!;
};

describe("generation with root and namespace types", () => {
  let dir: string;

  beforeEach(() => {
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    dir = mkdtempSync(join(tmpdir(), "gqlmd-pageless-links-"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetEvents();
    rmSync(dir, { recursive: true, force: true });
  });

  test.each<[string, TypeHierarchyObjectType]>([
    ["api", { api: {} }],
    ["entity", { entity: {} }],
    ["flat", { flat: {} }],
  ])("links to written pages only with %s hierarchy", async (_, hierarchy) => {
    for (const groupByDirective of [
      undefined,
      { directive: "doc", field: "category", fallback: "Common" },
    ]) {
      for (const categorySort of [undefined, "natural"] as const) {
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
          printTypeOptions: { ...DEFAULT_OPTIONS.printTypeOptions, hierarchy },
          groupByDirective,
        });

        const { links, deadLinks } = checkPageLinks(outputDir, BASE_PATH);

        expect(links.length).toBeGreaterThan(0);
        expect([...new Set(deadLinks)].toSorted()).toStrictEqual([]);
        // nor to an anchor that no heading of the page has
        expect(
          readFileSync(join(outputDir, findPage(outputDir, "user")), "utf8"),
        ).not.toMatch(/\]\(#(admin|my)-/);
      }
    }
  });
});
