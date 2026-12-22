import { buildSchema } from "graphql/utilities";
import type {
  GraphQLEnumType,
  GraphQLInputObjectType,
  GraphQLObjectType,
  GraphQLUnionType,
} from "graphql/type";

import type { ChangeBadge, PrintTypeOptions } from "@graphql-markdown/types";

import { CHANGE_BADGES, printChangeBadge } from "../../src/badge";
import { Printer } from "../../src/printer";
import { printSectionItem } from "../../src/section";

const schema = buildSchema(`
  type Query { users(limit: Int): [User] }
  type User { id: ID! name: String }
  input UserInput { name: String }
  enum Role { ADMIN GUEST }
  union Result = User
  interface Node { id: ID! }
`);

const user = schema.getType("User") as GraphQLObjectType;
const query = schema.getType("Query") as GraphQLObjectType;
const input = schema.getType("UserInput") as GraphQLInputObjectType;
const role = schema.getType("Role") as GraphQLEnumType;
const usersField = query.getFields().users;

const lookup = (entries: [object, ChangeBadge][]) => {
  return new WeakMap(entries);
};

describe("printChangeBadge", () => {
  test("returns an empty string without lookup, entry or object", () => {
    expect(printChangeBadge(user, {} as PrintTypeOptions)).toBe("");
    expect(
      printChangeBadge(user, { changeBadges: lookup([]) } as PrintTypeOptions),
    ).toBe("");
    expect(
      printChangeBadge("User", {
        changeBadges: lookup([]),
      } as PrintTypeOptions),
    ).toBe("");
  });

  test.each(["new", "updated"] as const)("renders the %s badge", (kind) => {
    const output = printChangeBadge(user, {
      changeBadges: lookup([[user, kind]]),
    } as PrintTypeOptions);
    expect(output).toContain(CHANGE_BADGES[kind].text);
  });

  test("uses the custom formatter when provided", () => {
    const formatMDXBadge = vi.fn(() => {
      return "<b/>";
    });
    expect(
      printChangeBadge(user, {
        changeBadges: lookup([[user, "new"]]),
        formatMDXBadge,
      } as unknown as PrintTypeOptions),
    ).toBe("<b/>");
    expect(formatMDXBadge).toHaveBeenCalledWith(CHANGE_BADGES.new);
  });
});

describe("change badges in printed output", () => {
  const init = async (changeBadges?: PrintTypeOptions["changeBadges"]) => {
    await Printer.init(schema, "schema", "/", {
      changeBadges,
      printTypeOptions: { typeBadges: false },
    });
  };
  const member = (entity: object, level?: number) => {
    return printSectionItem(entity, {
      ...Printer.options,
      ...(level === undefined ? {} : { level }),
    } as PrintTypeOptions);
  };

  test("type page tags carry the badge, independent of typeBadges", async () => {
    await init(lookup([[user, "new"]]));
    const page = String(await Printer.printType("User", user));
    expect(page).toContain(">New<");
    expect(page).toContain("New");
  });

  test("operation page carries the badge", async () => {
    await init(lookup([[usersField, "updated"]]));
    const page = String(await Printer.printType("users", usersField));
    expect(page).toContain(">Updated<");
  });

  test("fields, input fields and enum values carry the badge", async () => {
    const userField = user.getFields().name;
    const inputField = input.getFields().name;
    const enumValue = role.getValues()[0];
    await init(
      lookup([
        [userField, "new"],
        [inputField, "updated"],
        [enumValue, "new"],
      ]),
    );
    expect(member(userField)).toContain(">New<");
    expect(member(inputField)).toContain(">Updated<");
    expect(member(enumValue)).toContain(">New<");
  });

  test("arguments, union members and interfaces carry no badge", async () => {
    const arg = usersField.args[0];
    // Arguments are never in the lookup built by core.
    const everything = [schema.getType("Result"), schema.getType("Node")];
    await init(
      lookup(
        everything.map((e) => {
          return [e as object, "new" as const];
        }),
      ),
    );
    expect(member(arg, 5)).not.toMatch(/>(New|Updated)</);
    const page = String(
      await Printer.printType("Result", schema.getType("Result")),
    );
    // The union page itself is a type page: only its own entry may badge it.
    expect(page.match(/>New</g)?.length ?? 0).toBeLessThanOrEqual(1);
    expect(member(user.getFields().id)).not.toMatch(/>(New|Updated)</);
  });

  test("named types listed as entries carry no badge, even when changed", async () => {
    const result = schema.getType("Result") as GraphQLUnionType;
    const types = [...result.getTypes(), schema.getType("Node")];
    await init(
      lookup(
        types.map((t) => {
          return [t as object, "updated" as const];
        }),
      ),
    );
    for (const type of types) {
      expect(member(type as object)).not.toMatch(/>(New|Updated)</);
    }
    const page = String(await Printer.printType("Result", result));
    expect(page).not.toMatch(/>(New|Updated)</);
  });

  test("a field returning a changed type carries no badge", async () => {
    await init(lookup([[user, "new"]]));
    const page = String(await Printer.printType("Query", query));
    expect(page).not.toMatch(/>(New|Updated)</);
  });

  test("output is unchanged when the option is absent", async () => {
    await init(undefined);
    const without = String(await Printer.printType("User", user));
    await init(lookup([]));
    expect(String(await Printer.printType("User", user))).toBe(without);
    expect(without).not.toMatch(/>(New|Updated)</);
  });
});
