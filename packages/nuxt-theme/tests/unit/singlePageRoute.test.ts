import { describe, it, expect } from "vitest";
import { isSinglePageRoute } from "../../app/utils/single-page-route";

describe("isSinglePageRoute", () => {
  it("matches the base route, with or without a trailing slash", () => {
    expect(isSinglePageRoute("/api-reference", "/api-reference")).toBe(true);
    expect(isSinglePageRoute("/api-reference/", "/api-reference")).toBe(true);
    expect(isSinglePageRoute("/", "/")).toBe(true);
  });

  it("does not match another route under the base", () => {
    expect(
      isSinglePageRoute("/api-reference/schema_changelog", "/api-reference"),
    ).toBe(false);
  });
});
