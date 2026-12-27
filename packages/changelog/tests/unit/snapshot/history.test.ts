import type { SchemaChange, SchemaChangePath } from "@graphql-markdown/types";

import {
  findCycle,
  findFork,
  findHeads,
  remainingChanges,
} from "../../../src/snapshot/history";

const history = (entries: Record<string, string[]>) => {
  return new Map(Object.entries(entries));
};

const change = (
  message: string,
  changePath?: SchemaChangePath,
): SchemaChange => {
  return {
    message,
    criticality: { level: "BREAKING" },
    ...(changePath ? { changePath } : {}),
  } as SchemaChange;
};

const field: SchemaChangePath = { kind: "member", type: "Query", member: "a" };
const type: SchemaChangePath = { kind: "type", type: "Query" };
const directive: SchemaChangePath = { kind: "directive", directive: "a" };

/** Changes left when another head has `added` and the head has `side`. */
const left = (added: SchemaChange, side: SchemaChange[]) => {
  return remainingChanges([
    { changes: [added], recorded: [{ net: [added], side }] },
  ]);
};

describe("findHeads", () => {
  test("keeps the entries none of the others follows", () => {
    const entries = history({ c: ["a"], b: ["a"], a: [] });
    expect(findHeads(entries, ["c", "b", "a"])).toEqual(["c", "b"]);
  });
});

describe("findCycle", () => {
  test("lists only the entries of the circle", () => {
    const entries = history({ c: ["b"], b: ["a"], a: ["b"] });
    expect(findCycle(entries, "c")).toEqual(["b", "a"]);
  });

  test("finds an entry following itself", () => {
    expect(findCycle(history({ a: ["a"] }), "a")).toEqual(["a"]);
  });
});

describe("findFork", () => {
  test("finds the nearest common entry and the entries since then", () => {
    const entries = history({ c: ["b"], d: ["b"], b: ["a"], a: [] });
    expect(findFork(entries, "c", "d")).toEqual({ fork: "b", side: ["c"] });
  });

  test("has no fork between two first entries", () => {
    const entries = history({ b: [], a: [] });
    expect(findFork(entries, "a", "b")).toEqual({
      fork: undefined,
      side: ["a"],
    });
  });

  test("ends on a circle", () => {
    const entries = history({ c: ["b"], b: ["c"], d: ["b"] });
    expect(findFork(entries, "d", "c").side).toEqual(["d"]);
  });
});

describe("remainingChanges", () => {
  test("drops a change another head has", () => {
    expect(left(change("added", field), [])).toEqual([]);
  });

  test.each([
    ["the same item", field],
    ["its type", type],
  ])("keeps it when the head touched %s", (_, path) => {
    const added = change("added", field);
    expect(left(added, [change("other", path)])).toEqual([added]);
  });

  test("tells a directive from a type of the same name", () => {
    const added = change("added", directive);
    expect(left(added, [change("other", { kind: "type", type: "a" })])).toEqual(
      [],
    );
  });

  test("compares changes without path by message", () => {
    expect(left(change("added"), [change("other")])).toEqual([]);
    expect(left(change("added"), [change("added")])).toHaveLength(1);
  });

  test("lists a change of two heads once", () => {
    const head = { changes: [change("added", field)], recorded: [] };
    expect(remainingChanges([head, head])).toHaveLength(1);
  });
});
