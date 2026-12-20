import { describe, expect, test } from "vitest";

import { compareCodeUnits } from "../../src/compare";

describe("compareCodeUnits", () => {
  test("returns 0 for equal strings", () => {
    expect(compareCodeUnits("a", "a")).toBe(0);
  });

  test("orders by UTF-16 code unit, not by locale", () => {
    // localeCompare would place "a" before "B"; code-unit order does not.
    expect(compareCodeUnits("B", "a")).toBe(-1);
    expect(compareCodeUnits("a", "B")).toBe(1);
  });

  test("orders fixed-width ISO dates chronologically", () => {
    expect(
      ["2026-02-01T00:00:00Z", "2025-12-31T00:00:00Z"].sort(compareCodeUnits),
    ).toEqual(["2025-12-31T00:00:00Z", "2026-02-01T00:00:00Z"]);
  });
});
