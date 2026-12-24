import {
  buildSchema,
  type GraphQLEnumType,
  type GraphQLInputObjectType,
  type GraphQLInterfaceType,
  type GraphQLObjectType,
} from "graphql";

import type {
  ChangeBadge,
  ChangeBadgeIndex,
  GraphQLSchema,
} from "@graphql-markdown/types";

import { loadChangeBadges } from "../../../src/changelog/badges";

const { buildChangeBadgeIndex } = vi.hoisted(() => {
  return { buildChangeBadgeIndex: vi.fn() };
});
vi.mock("../../../src/changelog/loader", () => {
  return {
    loadChangelogModule: vi.fn(async () => {
      return { buildChangeBadgeIndex };
    }),
  };
});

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

/** Builds an index from `"Type"` or `"Type.member"` keys. */
const indexOf = (
  keys: string[],
  badge: ChangeBadge = "new",
): ChangeBadgeIndex => {
  const types = new Map<string, ChangeBadge>();
  const members = new Map<string, Map<string, ChangeBadge>>();
  for (const key of keys) {
    const [type, member] = key.split(".") as [string, string | undefined];
    if (member === undefined) {
      types.set(type, badge);
    } else {
      members.set(type, (members.get(type) ?? new Map()).set(member, badge));
    }
  }
  return { types, members };
};

/** The badges of the schema objects, when the changelog gives this index. */
const resolveIndex = async (
  index: ChangeBadgeIndex,
): Promise<ReadonlyMap<object, ChangeBadge> | undefined> => {
  buildChangeBadgeIndex.mockReturnValue(index);
  return loadChangeBadges({
    config: { badges: true },
    entries: [],
    schema,
  }) as Promise<ReadonlyMap<object, ChangeBadge> | undefined>;
};

const resolve = async (...keys: string[]): Promise<object[]> => {
  const badges = await resolveIndex(indexOf(keys));
  return [...(badges?.keys() ?? [])];
};

describe("loadChangeBadges() schema objects", () => {
  test.each([
    ["type", "User", schema.getType("User")],
    ["object field", "User.name", userType.getFields().name],
    ["interface field", "Node.id", nodeType.getFields().id],
    ["input field", "UserInput.name", inputType.getFields().name],
    ["enum value", "Role.GUEST", roleType.getValue("GUEST")],
  ])("resolves a %s to its schema object", async (_label, key, expected) => {
    expect.hasAssertions();

    expect(await resolve(key)).toStrictEqual([expected]);
  });

  test("resolves root operation fields of custom root types", async () => {
    expect.hasAssertions();

    const [entity] = await resolve("RootQuery.users");

    expect(entity).toBe(schema.getQueryType()?.getFields().users);
  });

  test("resolves namespaced operation fields to the same field objects", async () => {
    expect.hasAssertions();

    const [entity] = await resolve("AdminQuery.audit");
    const adminType = schema.getType("AdminQuery") as never as {
      getFields: () => Record<string, object>;
    };

    expect(entity).toBe(adminType.getFields().audit);
  });

  test("keeps the badge of each key", async () => {
    expect.hasAssertions();

    const badges = await resolveIndex(indexOf(["User"], "updated"));

    expect(badges?.get(schema.getType("User") as object)).toBe("updated");
  });

  test.each([
    ["type", "Missing"],
    ["member", "User.missing"],
    ["member of a missing type", "Missing.name"],
    ["prototype property", "User.constructor"],
    ["member of a scalar", "String.value"],
  ])("skips a %s absent from the schema", async (_label, key) => {
    expect.hasAssertions();

    // with nothing to badge, there is no lookup at all
    expect(await resolveIndex(indexOf([key]))).toBeUndefined();
  });
});
