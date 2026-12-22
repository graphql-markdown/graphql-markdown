import type {
  SchemaChange,
  SchemaChangeCategory,
  SchemaChangePath,
} from "@graphql-markdown/types";

import { buildChangeBadgeIndex } from "../../src/badges";
import type { ChangelogEntry } from "../../src/types";

const change = (
  category: SchemaChangeCategory | undefined,
  changePath: SchemaChangePath | undefined,
): SchemaChange => {
  return {
    type: "X",
    message: "m",
    criticality: { level: "SAFE" },
    ...(category === undefined ? {} : { category }),
    ...(changePath === undefined ? {} : { changePath }),
  };
};

const entry = (...changes: SchemaChange[]): ChangelogEntry => {
  return { ref: "r", date: "2026-01-01", changes };
};

/** Entries with the given changes as the newest, over an older base entry. */
const latest = (...changes: SchemaChange[]) => {
  return buildChangeBadgeIndex([
    entry(...changes),
    entry(change("added", { kind: "type", type: "Base" })),
  ]);
};

const type = (name: string): SchemaChangePath => {
  return { kind: "type", type: name };
};
const member = (t: string, m: string): SchemaChangePath => {
  return { kind: "member", type: t, member: m };
};
const argument = (t: string, m: string, a: string): SchemaChangePath => {
  return { kind: "argument", type: t, member: m, argument: a };
};

describe("buildChangeBadgeIndex()", () => {
  test("marks an added type as new", () => {
    expect([...latest(change("added", type("User")))]).toStrictEqual([
      ["User", "new"],
    ]);
  });

  test("marks a changed type as updated", () => {
    expect([...latest(change("changed", type("User")))]).toStrictEqual([
      ["User", "updated"],
    ]);
  });

  test("marks a new member as new and its type as updated", () => {
    const index = latest(change("added", member("User", "email")));
    expect(index.get("User.email")).toBe("new");
    expect(index.get("User")).toBe("updated");
  });

  test("marks a changed member as updated and its type as updated", () => {
    const index = latest(change("changed", member("User", "email")));
    expect(index.get("User.email")).toBe("updated");
    expect(index.get("User")).toBe("updated");
  });

  test("rolls an argument change up to its member and type", () => {
    const index = latest(change("added", argument("Query", "user", "id")));
    expect(index.get("Query.user")).toBe("updated");
    expect(index.get("Query")).toBe("updated");
    expect(index.size).toBe(2);
  });

  test("rolls an input field change up to the input type", () => {
    const index = latest(change("changed", member("UserInput", "name")));
    expect(index.get("UserInput.name")).toBe("updated");
    expect(index.get("UserInput")).toBe("updated");
  });

  test("marks only the parent type updated for a removed member", () => {
    expect([
      ...latest(change("removed", member("User", "email"))),
    ]).toStrictEqual([["User", "updated"]]);
  });

  test("gives a removed type no badge", () => {
    expect(latest(change("removed", type("User"))).size).toBe(0);
  });

  test("lets new win over updated", () => {
    const index = latest(
      change("changed", type("User")),
      change("added", type("User")),
      change("changed", member("Post", "title")),
      change("added", member("Post", "title")),
    );
    expect(index.get("User")).toBe("new");
    expect(index.get("Post.title")).toBe("new");
  });

  test("lets a new type suppress the badges of its members", () => {
    const index = latest(
      change("added", member("User", "id")),
      change("added", argument("User", "posts", "first")),
      change("added", type("User")),
    );
    expect([...index]).toStrictEqual([["User", "new"]]);
  });

  test("ignores description and deprecation changes", () => {
    expect(
      latest(
        change("description", type("User")),
        change("deprecation", member("User", "email")),
      ).size,
    ).toBe(0);
  });

  test("ignores directive and schema paths", () => {
    expect(
      latest(
        change("added", { kind: "directive", directive: "auth" }),
        change("changed", { kind: "schema" }),
      ).size,
    ).toBe(0);
  });

  test("skips changes without a change path or a category", () => {
    expect(
      latest(change("added", undefined), change(undefined, type("User"))).size,
    ).toBe(0);
  });

  test("returns an empty map for no entries", () => {
    const index = buildChangeBadgeIndex([]);
    expect(index).toBeInstanceOf(Map);
    expect(index.size).toBe(0);
  });

  test("returns an empty map when the only entry is the first one", () => {
    expect(
      buildChangeBadgeIndex([entry(change("added", type("User")))]).size,
    ).toBe(0);
  });

  test("returns an empty map when the first entry is the newest with changes", () => {
    expect(
      buildChangeBadgeIndex([entry(), entry(change("added", type("User")))])
        .size,
    ).toBe(0);
  });

  test("uses the newest entry that has changes", () => {
    const index = buildChangeBadgeIndex([
      entry(),
      entry(change("added", type("Newer"))),
      entry(change("added", type("Older"))),
    ]);
    expect([...index]).toStrictEqual([["Newer", "new"]]);
  });

  test("ignores older entries", () => {
    const index = buildChangeBadgeIndex([
      entry(change("changed", type("User"))),
      entry(change("added", type("Post"))),
      entry(change("added", type("Base"))),
    ]);
    expect([...index]).toStrictEqual([["User", "updated"]]);
  });
});
