/**
 * Unit tests for regex patterns and configuration constants.
 */

import { PATTERNS, CONFIG_CONSTANTS } from "../../../src/const/patterns";

describe("Regex Patterns", () => {
  describe("DIRECTIVE_NAME pattern", () => {
    it("should match valid directive names", () => {
      expect(PATTERNS.DIRECTIVE_NAME.test("@tag")).toBe(true);
      expect(PATTERNS.DIRECTIVE_NAME.test("@myDirective")).toBe(true);
      expect(PATTERNS.DIRECTIVE_NAME.test("@_private")).toBe(true);
      expect(PATTERNS.DIRECTIVE_NAME.test("@directive123")).toBe(true);
    });

    it("should capture the directive name", () => {
      const match = PATTERNS.DIRECTIVE_NAME.exec("@myDirective");
      expect(match?.groups?.directive).toBe("myDirective");
    });

    it("should not match invalid directive names", () => {
      expect(PATTERNS.DIRECTIVE_NAME.test("tag")).toBe(false);
      expect(PATTERNS.DIRECTIVE_NAME.test("@")).toBe(false);
      expect(PATTERNS.DIRECTIVE_NAME.test("@ tag")).toBe(false);
      expect(PATTERNS.DIRECTIVE_NAME.test("@tag-name")).toBe(false);
    });
  });

  describe("GROUP_BY_DIRECTIVE pattern", () => {
    it("should match basic group-by directive", () => {
      expect(PATTERNS.GROUP_BY_DIRECTIVE.test("@tag(name)")).toBe(true);
      expect(PATTERNS.GROUP_BY_DIRECTIVE.test("@category(type)")).toBe(true);
    });

    it("should capture directive name and field", () => {
      const match = PATTERNS.GROUP_BY_DIRECTIVE.exec("@tag(name)");
      expect(match?.[1]).toBe("tag");
      expect(match?.[2]).toBe("name");
      expect(match?.[3]).toBeUndefined();
    });

    it("should match group-by directive with fallback", () => {
      expect(PATTERNS.GROUP_BY_DIRECTIVE.test("@category(type|=Other)")).toBe(
        true,
      );
    });

    it("should capture directive name, field, and fallback", () => {
      const match = PATTERNS.GROUP_BY_DIRECTIVE.exec("@category(type|=Other)");
      expect(match?.[1]).toBe("category");
      expect(match?.[2]).toBe("type");
      expect(match?.[3]).toBe("Other");
    });

    it("should not match invalid formats", () => {
      expect(PATTERNS.GROUP_BY_DIRECTIVE.test("@tag()")).toBe(false);
      expect(PATTERNS.GROUP_BY_DIRECTIVE.test("tag(name)")).toBe(false);
      expect(PATTERNS.GROUP_BY_DIRECTIVE.test("@tag(name|=)")).toBe(false);
      expect(PATTERNS.GROUP_BY_DIRECTIVE.test("@tag(name-field)")).toBe(false);
    });
  });
});

describe("Configuration Constants", () => {
  describe("DEFAULT_GROUP", () => {
    it("should have correct default group name", () => {
      expect(CONFIG_CONSTANTS.DEFAULT_GROUP).toBe("Miscellaneous");
    });
  });
});
