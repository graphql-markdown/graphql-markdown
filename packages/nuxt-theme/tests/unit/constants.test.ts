import { describe, it, expect } from "vitest";
import { isChangelogDocPath, isLandingDocPath } from "../../constants";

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

describe("isChangelogDocPath", () => {
  it("matches the changelog page, with or without a trailing slash", () => {
    expect(isChangelogDocPath("/api-reference/changelog")).toBe(true);
    expect(isChangelogDocPath("/api-reference/changelog/")).toBe(true);
  });

  it("never matches a schema entity named changelog under a kind folder", () => {
    expect(isChangelogDocPath("/api-reference/types/objects/changelog")).toBe(
      false,
    );
    expect(isChangelogDocPath("/api-reference/queries/changelog")).toBe(false);
    expect(isChangelogDocPath("/api-reference/directives/changelog")).toBe(
      false,
    );
  });

  it("never matches lookalikes or kind-prefixed type pages", () => {
    expect(isChangelogDocPath("/api-reference/objects-changelog")).toBe(false);
    expect(isChangelogDocPath("/api-reference/changelog-entries")).toBe(false);
    expect(isChangelogDocPath("/api-reference/changelog/types")).toBe(false);
  });

  it("rejects an entity named Changelog in a custom group folder", () => {
    expect(
      isChangelogDocPath("/api-reference/billing/changelog", "Changelog"),
    ).toBe(false);
  });

  it("matches the generated page whatever its title", () => {
    expect(
      isChangelogDocPath("/api-reference/changelog", "Schema changes"),
    ).toBe(true);
    expect(
      isChangelogDocPath("/api-reference/changelog", "Changements du schéma"),
    ).toBe(true);
    expect(isChangelogDocPath("/api-reference/changelog", "Changelog")).toBe(
      false,
    );
    expect(isChangelogDocPath("/api-reference/changelog", " CHANGELOG ")).toBe(
      false,
    );
  });
});
