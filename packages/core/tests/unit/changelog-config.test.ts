import { getChangelogOption } from "../../src/changelog-config";

describe("getChangelogOption()", () => {
  test("returns undefined when the option is absent", () => {
    expect(getChangelogOption(undefined)).toBeUndefined();
    expect(getChangelogOption(null as never)).toBeUndefined();
  });

  test("leaves labels unset for the snapshot source unless given", () => {
    expect(getChangelogOption({ source: "snapshot" })).toStrictEqual({
      source: "snapshot",
    });
    expect(
      getChangelogOption({ source: "snapshot", labels: "tags" }),
    ).toStrictEqual({ source: "snapshot", labels: "tags" });
  });

  test("applies the git/tags defaults", () => {
    expect(getChangelogOption({})).toStrictEqual({
      source: "git",
      labels: "tags",
    });
  });

  test("keeps valid since, file and diff values", () => {
    expect(
      getChangelogOption(
        {
          source: "snapshot",
          labels: "dates",
          since: "v1.0.0",
          file: ".changelog",
          diff: { module: "@acme/diff", method: "diff" },
        },
        true,
      ),
    ).toStrictEqual({
      source: "snapshot",
      labels: "dates",
      since: "v1.0.0",
      file: ".changelog",
      diff: { module: "@acme/diff", method: "diff" },
    });
  });

  test.each([[false], [""], ["git"], [[]]])(
    "rejects the non-object option %j",
    (value) => {
      expect(() => {
        return getChangelogOption(value as never);
      }).toThrow("Option 'changelog' must be an object.");
    },
  );

  test("throws for an unknown key and names the supported ones", () => {
    expect(() => {
      return getChangelogOption({ sorce: "git" } as never);
    }).toThrow(/"changelog"[\s\S]*"source"/);
  });

  test.each([
    [{ source: "svn" }, "changelog.source"],
    [{ labels: "hash" }, "changelog.labels"],
    [{ source: null }, "changelog.source"],
    [{ labels: null }, "changelog.labels"],
    [{ since: "" }, "changelog.since"],
    [{ file: 3 }, "changelog.file"],
    [{ diff: "NONE" }, "changelog.diff"],
    [{ diff: [] }, "changelog.diff"],
  ])("throws for the invalid value %j", (value, name) => {
    expect(() => {
      return getChangelogOption(value as never);
    }).toThrow(name);
  });
});
