import { buildSchema } from "graphql";

import { Printer } from "@graphql-markdown/printer-legacy";

import { createEntityLinkResolver } from "../../../src/changelog/links";

const schema = buildSchema(`
  directive @example(value: String) on OBJECT

  type Project @example(value: "x") {
    id: ID!
  }

  enum Status { ACTIVE }

  type Query {
    project: Project
  }
`);

describe("createEntityLinkResolver", () => {
  // The Printer is shared: tests which initialize it for another schema must
  // not leak into the next one, whatever the order they run in.
  beforeEach(async () => {
    await Printer.init(schema, "api-reference", "/");
  });

  test("returns undefined while the printer options are not available", () => {
    expect(createEntityLinkResolver(schema, undefined)).toBeUndefined();
    expect(createEntityLinkResolver(schema, null)).toBeUndefined();
  });

  test("links types to the page the printer generates for them", () => {
    const resolve = createEntityLinkResolver(schema, Printer.options as never)!;
    expect(resolve("Project")).toBe("/api-reference/types/objects/project");
    expect(resolve("Status")).toBe("/api-reference/types/enums/status");
  });

  test("does not link the root operation types, which have no page", () => {
    const resolve = createEntityLinkResolver(schema, Printer.options as never)!;
    expect(resolve("Query")).toBeUndefined();
  });

  test("links directives written with their leading @", () => {
    const resolve = createEntityLinkResolver(schema, Printer.options as never)!;
    expect(resolve("@example")).toBe("/api-reference/types/directives/example");
  });

  test("does not link entities missing from the current schema", () => {
    const resolve = createEntityLinkResolver(schema, Printer.options as never)!;
    expect(resolve("Gone")).toBeUndefined();
    expect(resolve("@gone")).toBeUndefined();
  });

  test("links built-in directives to the page generated for them", () => {
    const resolve = createEntityLinkResolver(schema, Printer.options as never)!;
    expect(resolve("@deprecated")).toBe(
      "/api-reference/types/directives/deprecated",
    );
  });

  test("does not link built-in types", () => {
    const resolve = createEntityLinkResolver(schema, Printer.options as never)!;
    expect(resolve("String")).toBeUndefined();
    expect(resolve("__Schema")).toBeUndefined();
    expect(resolve("Project")).toBeDefined();
    expect(resolve("@example")).toBeDefined();
  });

  test("links a root field to the page of its operation", () => {
    const resolve = createEntityLinkResolver(schema, Printer.options as never)!;
    expect(resolve("Query.project")).toBe(
      "/api-reference/operations/queries/project",
    );
  });

  test("does not link members that have no page", () => {
    const resolve = createEntityLinkResolver(schema, Printer.options as never)!;
    expect(resolve("Query.gone")).toBeUndefined();
    expect(resolve("Project.id")).toBeUndefined();
    expect(resolve("Status.ACTIVE")).toBeUndefined();
  });

  test("links the operations of renamed root types", async () => {
    const renamed = buildSchema(`
      schema { query: Root mutation: Writes subscription: Events }
      type Root { a: ID }
      type Writes { b: ID }
      type Events { c: ID }
    `);
    await Printer.init(renamed, "api-reference", "/");
    const resolve = createEntityLinkResolver(
      renamed,
      Printer.options as never,
    )!;

    expect(resolve("Root.a")).toBe("/api-reference/operations/queries/a");
    expect(resolve("Writes.b")).toBe("/api-reference/operations/mutations/b");
    expect(resolve("Events.c")).toBe(
      "/api-reference/operations/subscriptions/c",
    );
  });

  describe("namespaced operations", () => {
    const namespaced = buildSchema(`
      type Query {
        admin: AdminQuery
        public: PublicQuery
        other: OtherQuery
      }
      type AdminQuery { users: ID, audit: AuditQuery }
      type AuditQuery { log: ID }
      type PublicQuery { shared: SharedQuery, me: ID }
      type OtherQuery { shared: SharedQuery }
      type SharedQuery { ping: ID }
    `);
    let resolve: (name: string) => string | undefined;

    beforeEach(async () => {
      await Printer.init(namespaced, "api", "/");
      resolve = createEntityLinkResolver(namespaced, Printer.options as never)!;
    });

    test.each(["AdminQuery", "Query.admin", "AuditQuery", "AdminQuery.audit"])(
      "does not link %s, which has no page",
      (name) => {
        expect(resolve(name)).toBeUndefined();
      },
    );

    test.each([
      ["AdminQuery.users", "/api/operations/queries/admin/users"],
      ["AuditQuery.log", "/api/operations/queries/admin/audit/log"],
      ["PublicQuery.me", "/api/operations/queries/public/me"],
    ])("links %s to its operation page", (name, url) => {
      expect(resolve(name)).toBe(url);
    });

    test("links to the group folder of the whole operation path", async () => {
      await Printer.init(namespaced, "api", "/", {
        groups: { queries: { "admin.users": "Accounts" } },
      } as never);
      const grouped = createEntityLinkResolver(
        namespaced,
        Printer.options as never,
      )!;

      expect(grouped("AdminQuery.users")).toBe(
        "/api/accounts/operations/queries/admin/users",
      );
    });

    test("does not link a field of a namespace reached by several paths", () => {
      expect(resolve("SharedQuery.ping")).toBeUndefined();
    });
  });
});
