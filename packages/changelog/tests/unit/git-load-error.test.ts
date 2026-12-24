import {
  describeLoadError,
  isInvalidSchemaError,
} from "../../src/git/load-error";

/** An error carrying a system error code. */
const systemError = (code: string): Error => {
  return Object.assign(new Error(`${code}: too many open files`), { code });
};

describe("isInvalidSchemaError()", () => {
  test.each([
    ["a validation error", new Error('Unknown type "Nope".')],
    ["a missing import", systemError("MODULE_NOT_FOUND")],
    ["wrapped parse errors", new AggregateError([new Error("Syntax Error")])],
  ])("accepts %s", (_kind, error) => {
    expect(isInvalidSchemaError(error)).toBe(true);
  });

  test.each([
    ["a system error", systemError("EMFILE")],
    [
      "a wrapped system error",
      new AggregateError([new Error("Syntax Error"), systemError("EMFILE")]),
    ],
    [
      "a system error as cause",
      new Error("failed", { cause: systemError("EMFILE") }),
    ],
    ["a crash", new TypeError("x is undefined")],
    ["an aggregate without any error", new AggregateError([])],
  ])("rejects %s", (_kind, error) => {
    expect(isInvalidSchemaError(error)).toBe(false);
  });
});

describe("describeLoadError()", () => {
  test("says a schema has no type instead of listing files", () => {
    const error = new Error("Unable to find any for the following pointers:");
    error.name = "NoTypeDefinitionsFound";

    expect(describeLoadError(error, [])).toBe(
      "The schema files hold no type definition.",
    );
  });

  test("shows the first non-empty line of the inner error", () => {
    const error = new AggregateError([new Error("\n  Not valid:\n> x")]);

    expect(describeLoadError(error, [])).toBe("Not valid:");
  });

  test("removes a known folder whose name holds spaces", () => {
    const error = new Error("Cannot read /My Own Repo/a.graphql now");

    expect(describeLoadError(error, ["/My Own Repo"])).toBe(
      "Cannot read <path>",
    );
  });
});
