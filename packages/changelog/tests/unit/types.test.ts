import { compareEntryDates } from "../../src/entry/dates";
import { sanitizeLabel } from "../../src/entry/labels";

describe("compareEntryDates", () => {
  test("orders valid dates newest first", () => {
    expect(compareEntryDates("2026-01-02", "2026-01-01")).toBeLessThan(0);
    expect(compareEntryDates("2026-01-01", "2026-01-02")).toBeGreaterThan(0);
    expect(compareEntryDates("2026-01-01", "2026-01-01")).toBe(0);
  });

  test("sorts invalid dates after valid ones", () => {
    expect(compareEntryDates("2026-01-01", "nope")).toBe(-1);
    expect(compareEntryDates("nope", "2026-01-01")).toBe(1);
    expect(compareEntryDates("nope", "also nope")).toBe(0);
  });
});

describe("sanitizeLabel", () => {
  test("replaces control characters, DEL and collapses whitespace", () => {
    expect(sanitizeLabel("a\u0000b\u001fc\u007fd")).toBe("a b c d");
    expect(sanitizeLabel("  a \n\t b  ")).toBe("a b");
  });

  test("replaces C1 and bidi/format controls with a space", () => {
    expect(sanitizeLabel("a\u0085b\u009fc")).toBe("a b c");
    expect(sanitizeLabel("a\u202Eb\u200Ec\u200Fd\u2066e\u2069f")).toBe(
      "a b c d e f",
    );
  });

  test("keeps the space character and printable characters", () => {
    expect(sanitizeLabel("v1.0 ~ final")).toBe("v1.0 ~ final");
    expect(sanitizeLabel("a\u0020b")).toBe("a b");
  });

  test("handles the whole label length", () => {
    expect(sanitizeLabel("ab")).toBe("ab");
    expect(sanitizeLabel("")).toBe("");
  });
});
