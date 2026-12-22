import {
  buildSchema,
  type GraphQLEnumType,
  type GraphQLInputObjectType,
  type GraphQLInterfaceType,
  type GraphQLObjectType,
} from "graphql";

import type { ChangeBadge, GraphQLSchema } from "@graphql-markdown/types";

import { resolveChangeBadges } from "../../../src/changelog/badges";

const schema = buildSchema(`
  schema { query: RootQuery mutation: RootMutation }
  type RootQuery { users: [User!]! admin: AdminQuery }
  type AdminQuery { audit: String }
  type RootMutation { addUser(name: String): User }
  type User { id: ID! name: String }
  interface Node { id: ID! }
  input UserInput { name: String }
  enum Role { ADMIN GUEST }
`) as unknown as GraphQLSchema;

const userType = schema.getType("User") as GraphQLObjectType;
const nodeType = schema.getType("Node") as GraphQLInterfaceType;
const inputType = schema.getType("UserInput") as GraphQLInputObjectType;
const roleType = schema.getType("Role") as GraphQLEnumType;

const resolve = (...keys: string[]): Map<object, ChangeBadge> => {
  return resolveChangeBadges(
    new Map(
      keys.map((key) => {
        return [key, "new" as ChangeBadge];
      }),
    ),
    schema,
  );
};

describe("resolveChangeBadges()", () => {
  test.each([
    ["type", "User", schema.getType("User")],
    ["object field", "User.name", userType.getFields().name],
    ["interface field", "Node.id", nodeType.getFields().id],
    ["input field", "UserInput.name", inputType.getFields().name],
    ["enum value", "Role.GUEST", roleType.getValue("GUEST")],
  ])("resolves a %s to its schema object", (_label, key, expected) => {
    expect.hasAssertions();

    expect([...resolve(key).keys()]).toStrictEqual([expected]);
  });

  test("resolves root operation fields of custom root types", () => {
    expect.hasAssertions();

    const [entity] = [...resolve("RootQuery.users").keys()];

    expect(entity).toBe(schema.getQueryType()?.getFields().users);
  });

  test("resolves namespaced operation fields to the same field objects", () => {
    expect.hasAssertions();

    const [entity] = [...resolve("AdminQuery.audit").keys()];
    const adminType = schema.getType("AdminQuery") as never as {
      getFields: () => Record<string, object>;
    };

    expect(entity).toBe(adminType.getFields().audit);
  });

  test("keeps the badge of each key", () => {
    expect.hasAssertions();

    const badges = resolveChangeBadges(
      new Map<string, ChangeBadge>([["User", "updated"]]),
      schema,
    );

    expect(badges.get(schema.getType("User") as object)).toBe("updated");
  });

  test.each([
    ["type", "Missing"],
    ["member", "User.missing"],
    ["member of a missing type", "Missing.name"],
    ["prototype property", "User.constructor"],
    ["member of a scalar", "String.value"],
  ])("skips a %s absent from the schema", (_label, key) => {
    expect.hasAssertions();

    expect(resolve(key).size).toBe(0);
  });
});
