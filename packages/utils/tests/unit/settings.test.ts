import {
  describeInvalidValue,
  describeUnsupportedSettings,
} from "../../src/settings";

describe("settings", () => {
  describe("describeInvalidValue()", () => {
    test.each([
      [undefined, "undefined"],
      [null, "null"],
      [[], "an array"],
      [["a"], "an array"],
      ["text", "text"],
      [42, "42"],
      [{}, "[object Object]"],
    ])("describes %j as %s", (value, expected) => {
      expect(describeInvalidValue(value)).toBe(expected);
    });
  });

  describe("describeUnsupportedSettings()", () => {
    const supported = new Set(["source", "since", "file"]);

    test("returns undefined when every key is supported", () => {
      expect(
        describeUnsupportedSettings({ source: "git" }, supported),
      ).toBeUndefined();
    });

    test("suggests the closest supported setting for a typo", () => {
      expect(describeUnsupportedSettings({ sorce: "git" }, supported)).toEqual({
        label: "setting",
        names: '"sorce" (did you mean "source"?)',
      });
    });

    test("gives no suggestion for a distant key", () => {
      expect(
        describeUnsupportedSettings({ completelyOther: 1 }, supported),
      ).toEqual({ label: "setting", names: '"completelyOther"' });
    });

    test("uses the plural label for several keys", () => {
      expect(
        describeUnsupportedSettings({ foo: 1, bar: 2 }, supported),
      ).toEqual({ label: "settings", names: '"foo", "bar"' });
    });
  });
});
