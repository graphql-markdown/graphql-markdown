import {
  DirectiveLocation,
  GraphQLDirective,
  GraphQLScalarType,
} from "graphql";

import { API_GROUPS, getApiGroupFolder } from "../../src/api-group";

const executable = new GraphQLDirective({
  name: "auth",
  locations: [DirectiveLocation.FIELD],
});
const scalar = new GraphQLScalarType({ name: "Date" });

describe("getApiGroupFolder()", () => {
  test.each([[null], [undefined], [false], [true], [{}]])(
    "returns the default folders if %s",
    (groups) => {
      expect.hasAssertions();

      expect(getApiGroupFolder(executable, groups)).toBe(API_GROUPS.operations);
      expect(getApiGroupFolder(scalar, groups)).toBe(API_GROUPS.types);
    },
  );

  test("returns the custom folders", () => {
    expect.hasAssertions();

    const groups = { operations: "My Ops", types: "My Types" };

    expect(getApiGroupFolder(executable, groups)).toBe("My Ops");
    expect(getApiGroupFolder(scalar, groups)).toBe("My Types");
  });

  test("keeps the default of the folder that is not renamed", () => {
    expect.hasAssertions();

    expect(getApiGroupFolder(executable, { types: "entities" })).toBe(
      API_GROUPS.operations,
    );
    expect(getApiGroupFolder(scalar, { types: "entities" })).toBe("entities");
  });
});
