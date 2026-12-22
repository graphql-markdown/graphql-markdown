import { buildSchema } from "graphql";
import { ChangeType, diff } from "@graphql-inspector/core";

import type { SchemaChange } from "@graphql-markdown/types";

import { classifyChange } from "../../src/change-path";
import { mapChangeToSchemaChange } from "../../src/index";

const DIRECTIVES = `
  directive @tag(name: String) repeatable on OBJECT | FIELD_DEFINITION | ARGUMENT_DEFINITION | ENUM_VALUE | INPUT_FIELD_DEFINITION | ENUM | UNION | SCALAR | INTERFACE | INPUT_OBJECT | SCHEMA
`;

const OLD_SDL = `
  ${DIRECTIVES}
  directive @gone on FIELD_DEFINITION
  directive @keep(a: String, b: String) on FIELD_DEFINITION
  scalar Date
  interface Node { id: ID! }
  type Query {
    user(id: ID!, limit: Int, drop: Int): User
    legacy: String @deprecated(reason: "old")
    removedField: Int
    described: String
    retyped: Int
    tagged: String @tag(name: "a")
  }
  type User implements Node @tag(name: "a") {
    id: ID!
    name: String
  }
  type Gone { x: Int }
  enum Role { ADMIN GUEST DROPPED }
  input Filter { a: String, b: Int, c: Int = 1 }
  union Result = User | Gone
  type Mutation { noop: Int }
`;

const NEW_SDL = `
  ${DIRECTIVES}
  directive @keep(a: Int, c: String) repeatable on FIELD_DEFINITION | OBJECT
  directive @fresh on FIELD_DEFINITION
  scalar Date @tag(name: "s")
  interface Node { id: ID! }
  type Query {
    user(id: Int!, limit: Int = 5, added: Int): User
    legacy: String
    added: Int
    "now described"
    described: String @tag(name: "q")
    retyped: String
    tagged: String @tag(name: "b")
    newlyDeprecated: Int @deprecated(reason: "no")
  }
  "A user"
  type User implements Node & Extra @tag(name: "a") @tag(name: "b") {
    id: ID!
    name: String
  }
  interface Extra { id: ID! }
  type Fresh @tag(name: "n") { id: ID! }
  enum Role { ADMIN GUEST NEWBIE @tag(name: "e") }
  input Filter { a: Int, b: Int, c: Int = 2, d: String }
  union Result = User | Fresh
  type Mutation { noop: Int }
`;

const compare = async (
  oldSdl: string,
  newSdl: string,
): Promise<SchemaChange[]> => {
  const changes = await diff(buildSchema(oldSdl), buildSchema(newSdl));
  return changes.map(mapChangeToSchemaChange);
};

describe("classifyChange", () => {
  let changes: SchemaChange[];

  beforeAll(async () => {
    changes = await compare(OLD_SDL, NEW_SDL);
  });

  const classified = (type: string): SchemaChange[] => {
    return changes.filter((change) => {
      return change.type === type;
    });
  };

  test.each([
    ["TYPE_ADDED", { kind: "type", type: "Fresh" }, "added"],
    ["TYPE_REMOVED", { kind: "type", type: "Gone" }, "removed"],
    ["TYPE_DESCRIPTION_ADDED", { kind: "type", type: "User" }, "description"],
    ["OBJECT_TYPE_INTERFACE_ADDED", { kind: "type", type: "User" }, "changed"],
    ["UNION_MEMBER_ADDED", { kind: "type", type: "Result" }, "changed"],
    ["UNION_MEMBER_REMOVED", { kind: "type", type: "Result" }, "changed"],
    [
      "FIELD_ADDED",
      { kind: "member", type: "Query", member: "added" },
      "added",
    ],
    [
      "FIELD_REMOVED",
      { kind: "member", type: "Query", member: "removedField" },
      "removed",
    ],
    [
      "FIELD_TYPE_CHANGED",
      { kind: "member", type: "Query", member: "retyped" },
      "changed",
    ],
    [
      "FIELD_DESCRIPTION_ADDED",
      { kind: "member", type: "Query", member: "described" },
      "description",
    ],
    [
      "FIELD_DEPRECATION_REMOVED",
      { kind: "member", type: "Query", member: "legacy" },
      "deprecation",
    ],
    [
      "FIELD_ARGUMENT_ADDED",
      { kind: "argument", type: "Query", member: "user", argument: "added" },
      "added",
    ],
    [
      "FIELD_ARGUMENT_REMOVED",
      { kind: "argument", type: "Query", member: "user", argument: "drop" },
      "removed",
    ],
    [
      "FIELD_ARGUMENT_TYPE_CHANGED",
      { kind: "argument", type: "Query", member: "user", argument: "id" },
      "changed",
    ],
    [
      "FIELD_ARGUMENT_DEFAULT_CHANGED",
      { kind: "argument", type: "Query", member: "user", argument: "limit" },
      "changed",
    ],
    [
      "INPUT_FIELD_ADDED",
      { kind: "member", type: "Filter", member: "d" },
      "added",
    ],
    [
      "INPUT_FIELD_TYPE_CHANGED",
      { kind: "member", type: "Filter", member: "a" },
      "changed",
    ],
    [
      "INPUT_FIELD_DEFAULT_VALUE_CHANGED",
      { kind: "member", type: "Filter", member: "c" },
      "changed",
    ],
    [
      "ENUM_VALUE_ADDED",
      { kind: "member", type: "Role", member: "NEWBIE" },
      "added",
    ],
    [
      "ENUM_VALUE_REMOVED",
      { kind: "member", type: "Role", member: "DROPPED" },
      "removed",
    ],
    ["DIRECTIVE_ADDED", { kind: "directive", directive: "fresh" }, "added"],
    ["DIRECTIVE_REMOVED", { kind: "directive", directive: "gone" }, "removed"],
    [
      "DIRECTIVE_ARGUMENT_ADDED",
      { kind: "directive", directive: "keep", argument: "c" },
      "added",
    ],
    [
      "DIRECTIVE_ARGUMENT_TYPE_CHANGED",
      { kind: "directive", directive: "keep", argument: "a" },
      "changed",
    ],
    [
      "DIRECTIVE_REPEATABLE_ADDED",
      { kind: "directive", directive: "keep" },
      "changed",
    ],
    [
      "DIRECTIVE_USAGE_OBJECT_ADDED",
      { kind: "type", type: "Fresh" },
      "changed",
    ],
    ["DIRECTIVE_USAGE_SCALAR_ADDED", { kind: "type", type: "Date" }, "changed"],
    [
      "DIRECTIVE_USAGE_ENUM_VALUE_ADDED",
      { kind: "member", type: "Role", member: "NEWBIE" },
      "changed",
    ],
  ] as const)("maps %s to %j (%s)", (type, changePath, category) => {
    const matches = classified(type);

    expect(matches.length).toBeGreaterThan(0);
    expect(
      matches.some((change) => {
        return (
          JSON.stringify(change.changePath) === JSON.stringify(changePath) &&
          change.category === category
        );
      }),
    ).toBe(true);
  });

  test("targets the annotated member for applied directives and keeps path untouched", () => {
    const usage = classified("DIRECTIVE_USAGE_FIELD_DEFINITION_ADDED");
    const described = usage.find((change) => {
      return (
        change.changePath?.kind === "member" &&
        change.changePath.member === "described"
      );
    });
    const retagged = classified("DIRECTIVE_USAGE_ARGUMENT_ADDED").find(
      (change) => {
        return (
          change.changePath?.kind === "member" &&
          change.changePath.member === "tagged"
        );
      },
    );

    expect(described).toMatchObject({
      changePath: { kind: "member", type: "Query", member: "described" },
      category: "changed",
    });
    expect(described?.path).toBeTypeOf("string");
    expect(retagged?.category).toBe("changed");
  });

  test("reports @deprecated directive usage as deprecation, not as an added directive", () => {
    const deprecated = changes.filter((change) => {
      return (
        change.type.startsWith("DIRECTIVE_USAGE_FIELD") &&
        change.message.includes("@deprecated")
      );
    });

    expect(deprecated.length).toBeGreaterThan(0);
    for (const change of deprecated) {
      expect(change.category).toBe("deprecation");
    }
  });

  test("covers every GraphQL Inspector change type", () => {
    // Any meta key resolves to a name, so only the table coverage is checked.
    const anyMeta = new Proxy(
      {},
      {
        get: () => {
          return "X";
        },
      },
    );

    const unmapped = Object.values(ChangeType).filter((type) => {
      return classifyChange(type, anyMeta).changePath === undefined;
    });

    expect(unmapped).toEqual([]);
  });

  test("covers every entity kind and category", async () => {
    const kinds = new Set(
      changes.map((change) => {
        return change.changePath?.kind;
      }),
    );
    const categories = new Set(
      changes.map((change) => {
        return change.category;
      }),
    );
    const schemaChange = await compare(
      "type Query { a: Int }",
      "type Query { a: Int } type Other { a: Int } schema { query: Other }",
    );
    schemaChange.forEach((change) => {
      return kinds.add(change.changePath?.kind);
    });

    expect([...kinds]).toEqual(
      expect.arrayContaining([
        "type",
        "member",
        "argument",
        "directive",
        "schema",
      ]),
    );
    expect([...categories]).toEqual(
      expect.arrayContaining([
        "added",
        "removed",
        "changed",
        "description",
        "deprecation",
      ]),
    );
  });

  test("resolves directive argument usage from the nearest ancestors", () => {
    expect(
      classifyChange("DIRECTIVE_USAGE_ARGUMENT_ADDED", {
        directiveName: "tag",
        parentTypeName: "Query",
        parentFieldName: "user",
        parentArgumentName: "id",
      }),
    ).toEqual({
      changePath: {
        kind: "argument",
        type: "Query",
        member: "user",
        argument: "id",
      },
      category: "changed",
    });
    expect(
      classifyChange("DIRECTIVE_USAGE_ARGUMENT_REMOVED", {
        directiveName: "deprecated",
        parentTypeName: "Role",
        parentEnumValueName: "ADMIN",
      }),
    ).toEqual({
      changePath: { kind: "member", type: "Role", member: "ADMIN" },
      category: "deprecation",
    });
    expect(
      classifyChange("DIRECTIVE_USAGE_ARGUMENT_ADDED", {
        directiveName: "tag",
        parentTypeName: null,
      }).changePath,
    ).toEqual({ kind: "schema" });
    expect(
      classifyChange("DIRECTIVE_USAGE_ARGUMENT_ADDED", {
        directiveName: "tag",
      }).changePath,
    ).toBeUndefined();
  });

  test("leaves unknown change types and incomplete meta unclassified", () => {
    expect(classifyChange("SOMETHING_NEW", { typeName: "User" })).toEqual({});
    expect(classifyChange("FIELD_ADDED", { typeName: "User" })).toEqual({});
    expect(classifyChange("FIELD_ADDED", undefined)).toEqual({});
    expect(classifyChange("FIELD_ADDED", null)).toEqual({});
  });
});
