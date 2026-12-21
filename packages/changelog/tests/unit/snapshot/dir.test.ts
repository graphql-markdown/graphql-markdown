import { describe, expect, test } from "vitest";

import { defaultSnapshotDir } from "../../../src/snapshot/dir";

describe("defaultSnapshotDir", () => {
  test.each([undefined, null, "default"])(
    "keeps the unsuffixed directory for %s",
    (id) => {
      expect(defaultSnapshotDir(id)).toBe(".graphql-markdown/changelog");
    },
  );

  test("suffixes a custom instance id", () => {
    expect(defaultSnapshotDir("docs-v2")).toBe(
      ".graphql-markdown/changelog-docs-v2",
    );
  });

  test.each([
    ["../x", ".graphql-markdown/changelog-.._x"],
    ["a/b\\c", ".graphql-markdown/changelog-a_b_c"],
    ["", ".graphql-markdown/changelog-_"],
    [".", ".graphql-markdown/changelog-_"],
    ["..", ".graphql-markdown/changelog-_"],
  ])("sanitizes the hostile id %j", (id, expected) => {
    expect(defaultSnapshotDir(id)).toBe(expected);
  });
});
