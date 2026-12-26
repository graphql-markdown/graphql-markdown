import { isNonSchemaFileName } from "../../src/schema/files";

describe("isNonSchemaFileName()", () => {
  test.each([
    ["LICENSE"],
    ["ReadMe"],
    ["a.md"],
    ["a.JSON"],
    [".md"],
    ["a.b.yml"],
  ])("takes %s for a file without a schema", (name) => {
    expect(isNonSchemaFileName(name)).toBe(true);
  });

  test.each([
    ["md"],
    ["license.old"],
    ["v.next"],
    ["a.graphql"],
    ["a.md."],
    ["d"],
  ])("takes %s for a possible folder", (name) => {
    expect(isNonSchemaFileName(name)).toBe(false);
  });
});
