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
      isChangelogDoc({ path: "/api-reference/schema_changelog", meta: marker }),
    ).toBe(true);
    expect(
      isChangelogDoc({ path: "/api-reference/history", meta: marker }),
    ).toBe(true);
    expect(
      isChangelogDoc({
        path: "/api-reference/types/objects/schema_changelog",
        meta: marker,
      }),
    ).toBe(true);
  });

  it("never takes an entity titled Changelog for the page without the marker", () => {
    const meta = { kind: "objects", title: "Changelog" };
    for (const path of [
      "/api-reference/types/objects/schema_changelog",
      "/api-reference/02-objects/schema_changelog",
      "/api-reference/queries/billing/schema_changelog",
      "/api-reference/billing/types/enums/schema_changelog",
      "/api-reference/objects-schema_changelog",
      "/api-reference/queries-schema_changelog",
    ]) {
      expect(isChangelogDoc({ path, meta })).toBe(false);
      expect(isChangelogDoc({ path })).toBe(false);
    }
  });

  it("falls back to the path for the root changelog page", () => {
    expect(isChangelogDoc({ path: "/api-reference/schema_changelog" })).toBe(
      true,
    );
    expect(isChangelogDoc({ path: "/api-reference/schema_changelog/" })).toBe(
      true,
    );
    expect(
      isChangelogDoc({ path: "/api-reference/schema_changelog", meta: {} }),
    ).toBe(true);
    expect(
      isChangelogDoc({ path: "/api-reference/billing/schema_changelog" }),
    ).toBe(true);
  });

  it("ignores the letter case of the path", () => {
    expect(isChangelogDoc({ path: "/api-reference/SCHEMA_CHANGELOG" })).toBe(
      true,
    );
  });

  it("leaves a plain changelog page without the marker alone", () => {
    expect(isChangelogDoc({ path: "/api-reference/changelog" })).toBe(false);
  });

  it("never matches lookalikes", () => {
    expect(
      isChangelogDoc({ path: "/api-reference/schema_changelog-entries" }),
    ).toBe(false);
    expect(
      isChangelogDoc({ path: "/api-reference/schema_changelog/types" }),
    ).toBe(false);
  });
});
