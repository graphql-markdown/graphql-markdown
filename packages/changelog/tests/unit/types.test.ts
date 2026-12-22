import { compareEntryDates } from "../../src/entry/dates";
import { isChangelogEntry, isSchemaChange } from "../../src/entry/validation";
import { sanitizeLabel } from "../../src/entry/labels";
import { isUpwardRelative } from "../../src/paths";

const validChange = { message: "m", criticality: { level: "SAFE" } };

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

describe("isUpwardRelative", () => {
  test.each([
    ["..", true],
    ["../a", true],
    ["..\\a", true],
    ["..config", false],
    ["a/..", false],
    ["", false],
  ])("%j -> %s", (rel, expected) => {
    expect(isUpwardRelative(rel)).toBe(expected);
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

describe("isSchemaChange", () => {
  test("accepts a structural change", () => {
    expect(isSchemaChange(validChange)).toBe(true);
  });

  test.each([
    { kind: "type", type: "T" },
    { kind: "member", type: "T", member: "m" },
    { kind: "argument", type: "T", member: "m", argument: "a" },
    { kind: "directive", directive: "d" },
    { kind: "directive", directive: "d", argument: "a" },
    { kind: "schema" },
  ])("accepts the change path %j", (changePath) => {
    expect(
      isSchemaChange({ ...validChange, changePath, category: "added" }),
    ).toBe(true);
  });

  test.each([
    ["null", null],
    ["a string", "x"],
    ["no message", { criticality: { level: "SAFE" } }],
    ["numeric message", { message: 1, criticality: { level: "SAFE" } }],
    ["no criticality", { message: "m" }],
    ["null criticality", { message: "m", criticality: null }],
    ["string criticality", { message: "m", criticality: "SAFE" }],
    ["no level", { message: "m", criticality: {} }],
    ["unknown category", { ...validChange, category: "renamed" }],
    ["null category", { ...validChange, category: null }],
    ["string changePath", { ...validChange, changePath: "Query.a" }],
    ["unknown path kind", { ...validChange, changePath: { kind: "x" } }],
    [
      "type path without name",
      { ...validChange, changePath: { kind: "type" } },
    ],
    [
      "member path without member",
      { ...validChange, changePath: { kind: "member", type: "T" } },
    ],
    [
      "argument path with numeric argument",
      {
        ...validChange,
        changePath: { kind: "argument", type: "T", member: "m", argument: 1 },
      },
    ],
    [
      "directive path with empty argument",
      {
        ...validChange,
        changePath: { kind: "directive", directive: "d", argument: "" },
      },
    ],
    ["numeric level", { message: "m", criticality: { level: 1 } }],
  ])("rejects %s", (_name, value) => {
    expect(isSchemaChange(value)).toBe(false);
  });
});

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
