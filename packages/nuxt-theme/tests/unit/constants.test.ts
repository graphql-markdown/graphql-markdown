import { describe, it, expect } from "vitest";
import { isChangelogDoc, isLandingDocPath } from "../../constants";

describe("isLandingDocPath", () => {
  it("is true when the last segment is the landing doc name", () => {
    expect(isLandingDocPath("/api-reference/generated")).toBe(true);
  });

  it("is false for lookalike names", () => {
    expect(isLandingDocPath("/api-reference/generated-things")).toBe(false);
  });

  it("is false for regular entries", () => {
    expect(isLandingDocPath("/api-reference/objects-user")).toBe(false);
  });
});

describe("isChangelogDoc", () => {
  // Same literal as the front matter written by @graphql-markdown/changelog.
  const marker = { gqlmd_page: "changelog" };

  it("trusts the marker, whatever the path or title", () => {
    expect(
      isChangelogDoc({ path: "/api-reference/changelog", meta: marker }),
    ).toBe(true);
    expect(
      isChangelogDoc({ path: "/api-reference/history", meta: marker }),
    ).toBe(true);
    expect(
      isChangelogDoc({
        path: "/api-reference/types/objects/changelog",
        meta: marker,
      }),
    ).toBe(true);
  });

  it("never takes an entity titled Changelog for the page without the marker", () => {
    const meta = { kind: "objects", title: "Changelog" };
    for (const path of [
      "/api-reference/types/objects/changelog",
      "/api-reference/02-objects/changelog",
      "/api-reference/queries/billing/changelog",
      "/api-reference/billing/types/enums/changelog",
      "/api-reference/objects-changelog",
      "/api-reference/queries-changelog",
    ]) {
      expect(isChangelogDoc({ path, meta })).toBe(false);
      expect(isChangelogDoc({ path })).toBe(false);
    }
  });

  it("falls back to the path for the root changelog page", () => {
    expect(isChangelogDoc({ path: "/api-reference/changelog" })).toBe(true);
    expect(isChangelogDoc({ path: "/api-reference/changelog/" })).toBe(true);
    expect(isChangelogDoc({ path: "/api-reference/changelog", meta: {} })).toBe(
      true,
    );
    expect(isChangelogDoc({ path: "/api-reference/billing/changelog" })).toBe(
      true,
    );
  });

  it("never matches lookalikes", () => {
    expect(isChangelogDoc({ path: "/api-reference/changelog-entries" })).toBe(
      false,
    );
    expect(isChangelogDoc({ path: "/api-reference/changelog/types" })).toBe(
      false,
    );
  });
});
