import { log } from "@graphql-markdown/logger";

import { schemaLocationToPaths } from "../../src/schema/location";

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { warn: "warn" } };
});

describe("schemaLocationToPaths()", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test.each([
    ["./schema/**/*.graphql", "./schema"],
    ["schema/*.graphql", "schema"],
    ["*.graphql", "."],
    ["schema.graphql", "schema.graphql"],
  ])("reduces the location %s to the git path %s", (location, expected) => {
    expect(schemaLocationToPaths(location)).toStrictEqual([expected]);
  });

  test("warns when it reduces a glob, naming the directory used", () => {
    schemaLocationToPaths("schema/**/*.graphql");

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('uses the directory "schema"'),
      "warn",
    );
  });

  test("accepts a list and drops non-string entries", () => {
    expect(
      schemaLocationToPaths(["a.graphql", { pointer: "b" }, 3, "c.graphql"]),
    ).toStrictEqual(["a.graphql", "c.graphql"]);
  });

  test("skips URLs with a warning that shows only the origin", () => {
    const paths = schemaLocationToPaths([
      "https://user:secret@example.com/schema.graphql?token=abc",
      "schema.graphql",
    ]);

    expect(paths).toStrictEqual(["schema.graphql"]);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('"https://example.com"'),
      "warn",
    );
    expect(vi.mocked(log).mock.calls[0]![0]).not.toContain("secret");
  });

  test("returns no path for a location that is not a string or a list", () => {
    expect(schemaLocationToPaths(undefined)).toStrictEqual([]);
  });
});
