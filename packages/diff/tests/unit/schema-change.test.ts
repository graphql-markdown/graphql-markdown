import type { SchemaChange } from "@graphql-markdown/types";

import { isSchemaChange, pickSchemaChange } from "../../src/schema-change";

const validChange = {
  message: "m",
  criticality: { level: "SAFE" as const },
};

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

describe("pickSchemaChange", () => {
  test.each([
    { kind: "type", type: "T" },
    { kind: "member", type: "T", member: "m" },
    { kind: "argument", type: "T", member: "m", argument: "a" },
    { kind: "directive", directive: "d" },
    { kind: "directive", directive: "d", argument: "a" },
    { kind: "schema" },
  ] as const)("drops unknown properties with the change path %j", (path) => {
    const change = {
      type: "t",
      message: "m",
      path: "p",
      category: "added" as const,
      criticality: { level: "SAFE" as const, reason: "r" },
    };

    expect(
      pickSchemaChange({
        ...change,
        changePath: { ...path, extra: "x" },
        criticality: { ...change.criticality, extra: "x" },
        extra: "x",
      } as SchemaChange),
    ).toStrictEqual({ ...change, changePath: path });
  });

  test("does not add a missing change path or category", () => {
    expect(
      pickSchemaChange({ ...validChange, extra: "x" } as SchemaChange),
    ).toStrictEqual(validChange);
  });
});
