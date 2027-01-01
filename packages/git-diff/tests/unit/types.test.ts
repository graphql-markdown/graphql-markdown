import { isChangelogEntry } from "../../src/entry/validation";

const validChange = { message: "m", criticality: { level: "SAFE" } };

describe("isChangelogEntry", () => {
  const entry = { ref: "r", date: "2026-01-01", changes: [validChange] };

  test("accepts entries with and without a label", () => {
    expect(isChangelogEntry(entry)).toBe(true);
    expect(isChangelogEntry({ ...entry, label: "v1" })).toBe(true);
    expect(isChangelogEntry({ ...entry, changes: [] })).toBe(true);
  });

  test("accepts an optional string release", () => {
    expect(isChangelogEntry({ ...entry, release: "v1" })).toBe(true);
  });

  test.each([
    ["null", null],
    ["a string", "x"],
    ["missing ref", { ...entry, ref: undefined }],
    ["numeric ref", { ...entry, ref: 1 }],
    ["missing date", { ...entry, date: undefined }],
    ["numeric date", { ...entry, date: 1 }],
    ["numeric label", { ...entry, label: 1 }],
    ["null label", { ...entry, label: null }],
    ["numeric release", { ...entry, release: 1 }],
    ["null release", { ...entry, release: null }],
    ["missing changes", { ...entry, changes: undefined }],
    ["non-array changes", { ...entry, changes: {} }],
    ["one malformed change", { ...entry, changes: [validChange, {}] }],
  ])("rejects %s", (_name, value) => {
    expect(isChangelogEntry(value)).toBe(false);
  });
});
