import { parseChangelogConfig } from "../../src/config";

const parseDiffStub = vi.fn((d: unknown) => {
  return d as never;
});

describe("parseChangelogConfig()", () => {
  beforeEach(() => {
    parseDiffStub.mockClear();
  });

  test("returns undefined when the option is absent", () => {
    expect(parseChangelogConfig(undefined, parseDiffStub)).toBeUndefined();
    expect(parseChangelogConfig(null, parseDiffStub)).toBeUndefined();
  });

  test("leaves labels unset for the snapshot source unless given", () => {
    expect(
      parseChangelogConfig({ source: "snapshot" }, parseDiffStub),
    ).toStrictEqual({ source: "snapshot" });
    expect(
      parseChangelogConfig(
        { source: "snapshot", labels: "tags" },
        parseDiffStub,
      ),
    ).toStrictEqual({ source: "snapshot", labels: "tags" });
  });

  test("applies the git/tags defaults", () => {
    expect(parseChangelogConfig({}, parseDiffStub)).toStrictEqual({
      source: "git",
      labels: "tags",
    });
  });

  test("keeps valid since and file values", () => {
    expect(
      parseChangelogConfig(
        {
          source: "snapshot",
          labels: "dates",
          since: "v1.0.0",
          file: ".changelog",
        },
        parseDiffStub,
      ),
    ).toStrictEqual({
      source: "snapshot",
      labels: "dates",
      since: "v1.0.0",
      file: ".changelog",
    });
  });

  test.each([[false], [""], ["git"], [[]]])(
    "rejects the non-object option %j",
    (value) => {
      expect(() => {
        return parseChangelogConfig(value, parseDiffStub);
      }).toThrow("Option 'changelog' must be an object.");
    },
  );

  test("throws for an unknown key and names the supported ones", () => {
    expect(() => {
      return parseChangelogConfig({ sorce: "git" }, parseDiffStub);
    }).toThrow(/"changelog"[\s\S]*"source"/);
  });

  test.each([
    [{ source: "svn" }, "changelog.source"],
    [{ labels: "hash" }, "changelog.labels"],
    [{ source: null }, "changelog.source"],
    [{ labels: null }, "changelog.labels"],
    [{ since: "" }, "changelog.since"],
    [{ file: 3 }, "changelog.file"],
    [{ badges: "yes" }, "changelog.badges"],
    [{ badges: null }, "changelog.badges"],
  ])("throws for the invalid value %j", (value, name) => {
    expect(() => {
      return parseChangelogConfig(value, parseDiffStub);
    }).toThrow(name);
  });

  test("keeps an explicit badges boolean and leaves it unset otherwise", () => {
    expect(parseChangelogConfig({ badges: true }, parseDiffStub)).toStrictEqual(
      { source: "git", labels: "tags", badges: true },
    );
    expect(
      parseChangelogConfig({ badges: false }, parseDiffStub),
    ).toStrictEqual({ source: "git", labels: "tags", badges: false });
    expect(parseChangelogConfig({}, parseDiffStub)).not.toHaveProperty(
      "badges",
    );
  });

  test("keeps a valid badges object", () => {
    expect(
      parseChangelogConfig(
        { badges: { latest: "release", includeUnreleased: true } },
        parseDiffStub,
      ),
    ).toStrictEqual({
      source: "git",
      labels: "tags",
      badges: { latest: "release", includeUnreleased: true },
    });
    expect(
      parseChangelogConfig({ badges: { latest: "entry" } }, parseDiffStub),
    ).toStrictEqual({
      source: "git",
      labels: "tags",
      badges: { latest: "entry" },
    });
  });

  test("allows includeUnreleased false with latest entry", () => {
    expect(
      parseChangelogConfig(
        { badges: { latest: "entry", includeUnreleased: false } },
        parseDiffStub,
      ),
    ).toHaveProperty("badges", { latest: "entry", includeUnreleased: false });
  });

  test.each([
    [{ latest: "release", extra: 1 }, /Unsupported setting "extra"/],
    [
      {},
      /"changelog.badges.latest" is required \(allowed: "entry", "release"\)/,
    ],
    [{ latest: "v1.2.0" }, /use "changelog.since"/],
    [{ latest: "release", includeUnreleased: "yes" }, /expected a boolean/],
    [
      { latest: "entry", includeUnreleased: true },
      /includeUnreleased needs latest: "release"/,
    ],
    [[], /must be a boolean or an object/],
  ])("throws for the invalid badges object %j", (badges, message) => {
    expect(() => {
      return parseChangelogConfig({ badges }, parseDiffStub);
    }).toThrow(message);
  });

  test("passes record.diff to parseDiff and returns its result", () => {
    const diff = { module: "@acme/diff", method: "diff" };
    const result = parseChangelogConfig({ diff }, parseDiffStub);
    expect(parseDiffStub).toHaveBeenCalledWith(diff);
    expect(result).toStrictEqual({ source: "git", labels: "tags", diff });
  });

  test("calls parseDiff with undefined and omits diff when it returns undefined", () => {
    const parseDiff = vi.fn(() => {
      return undefined;
    });
    const result = parseChangelogConfig({}, parseDiff);
    expect(parseDiff).toHaveBeenCalledWith(undefined);
    expect(result).not.toHaveProperty("diff");
  });
});
