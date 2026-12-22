import {
  MODULE_SPECIFIER_HINT,
  moduleSchemeOf,
  validateModuleSpecifierScheme,
} from "../../../src/module/module-specifier";

describe("module-specifier", () => {
  describe("moduleSchemeOf", () => {
    test.each([
      ["data:text/javascript,1", "data"],
      ["https://x.dev/a.js", "https"],
      ["node:fs", "node"],
    ])("returns the scheme of %s", (specifier, expected) => {
      expect(moduleSchemeOf(specifier)).toBe(expected);
    });

    test.each(["C:\\x.js", "pkg", "./a.js", "@scope/pkg"])(
      "returns undefined for %s",
      (specifier) => {
        expect(moduleSchemeOf(specifier)).toBeUndefined();
      },
    );
  });

  describe("validateModuleSpecifierScheme", () => {
    test.each(["pkg", "@scope/pkg/sub", "./a.js", "../a.js", "/abs/a.js"])(
      "accepts %s",
      (specifier) => {
        expect(() => {
          validateModuleSpecifierScheme(specifier, "opt");
        }).not.toThrow();
      },
    );

    test("rejects a URL scheme with the hint", () => {
      expect(() => {
        validateModuleSpecifierScheme("data:text/javascript,1", "opt");
      }).toThrow(
        `Invalid module specifier "data:text/javascript,1" for "opt": the "data:" URL scheme is not allowed. ${MODULE_SPECIFIER_HINT}`,
      );
    });

    test.each([" data:text/javascript,1", "da\tta:x", "pkg\n"])(
      "rejects strippable characters in %j",
      (specifier) => {
        expect(() => {
          validateModuleSpecifierScheme(specifier, "opt");
        }).toThrow(/leading or trailing whitespace, or control characters/);
      },
    );
  });
});
