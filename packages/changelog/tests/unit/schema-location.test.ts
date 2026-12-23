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
    ["./schema/**/*.graphql"],
    ["schema/*.graphql"],
    ["*.graphql"],
    ["schema.graphql"],
  ])("keeps the location %s as the git path", (location) => {
    expect(schemaLocationToPaths(location)).toStrictEqual([location]);
  });

  test("keeps the exclusions of a location list", () => {
    expect(
      schemaLocationToPaths(["schema/*.graphql", "!schema/internal.graphql"]),
    ).toStrictEqual(["schema/*.graphql", "!schema/internal.graphql"]);
  });

  test("returns no path for exclusions alone", () => {
    expect(schemaLocationToPaths(["!schema/internal.graphql"])).toStrictEqual(
      [],
    );
  });

  test("accepts a list, reading the keys of pointer objects", () => {
    expect(
      schemaLocationToPaths([
        "a.graphql",
        { "!b.graphql": {} },
        3,
        null,
        "c.graphql",
      ]),
    ).toStrictEqual(["a.graphql", "!b.graphql", "c.graphql"]);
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
