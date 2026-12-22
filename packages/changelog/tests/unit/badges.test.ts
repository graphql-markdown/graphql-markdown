import type {
  ChangeBadgeIndex,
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

/** Flattens an index into `Type` and `Type.member` keys for assertions. */
const flat = (index: ChangeBadgeIndex): [string, string][] => {
  return [
    ...index.types,
    ...[...index.members].flatMap(([t, badges]) => {
      return [...badges].map(([m, badge]): [string, string] => {
        return [`${t}.${m}`, badge];
      });
    }),
  ];
};

describe("buildChangeBadgeIndex()", () => {
  test("marks an added type as new", () => {
    expect(flat(latest(change("added", type("User"))))).toStrictEqual([
      ["User", "new"],
    ]);
  });

  test("marks a changed type as updated", () => {
    expect(flat(latest(change("changed", type("User"))))).toStrictEqual([
      ["User", "updated"],
    ]);
  });

  test("marks a new member as new and its type as updated", () => {
    const index = latest(change("added", member("User", "email")));
    expect(index.members.get("User")?.get("email")).toBe("new");
    expect(index.types.get("User")).toBe("updated");
  });

  test("marks a changed member as updated and its type as updated", () => {
    const index = latest(change("changed", member("User", "email")));
    expect(index.members.get("User")?.get("email")).toBe("updated");
    expect(index.types.get("User")).toBe("updated");
  });

  test("rolls an argument change up to its member and type", () => {
    const index = latest(change("added", argument("Query", "user", "id")));
    expect(index.members.get("Query")?.get("user")).toBe("updated");
    expect(index.types.get("Query")).toBe("updated");
    expect(flat(index)).toHaveLength(2);
  });

  test("rolls an input field change up to the input type", () => {
    const index = latest(change("changed", member("UserInput", "name")));
    expect(index.members.get("UserInput")?.get("name")).toBe("updated");
    expect(index.types.get("UserInput")).toBe("updated");
  });

  test("marks only the parent type updated for a removed member", () => {
    expect(
      flat(latest(change("removed", member("User", "email")))),
    ).toStrictEqual([["User", "updated"]]);
  });

  test("gives a removed type no badge", () => {
    expect(flat(latest(change("removed", type("User"))))).toHaveLength(0);
  });

  test("lets new win over updated", () => {
    const index = latest(
      change("changed", type("User")),
      change("added", type("User")),
      change("changed", member("Post", "title")),
      change("added", member("Post", "title")),
    );
    expect(index.types.get("User")).toBe("new");
    expect(index.members.get("Post")?.get("title")).toBe("new");
  });

  test("lets a new type suppress the badges of its members", () => {
    const index = latest(
      change("added", member("User", "id")),
      change("added", argument("User", "posts", "first")),
      change("added", type("User")),
    );
    expect(flat(index)).toStrictEqual([["User", "new"]]);
    expect(index.members.has("User")).toBe(false);
  });

  test("ignores description and deprecation changes", () => {
    expect(
      flat(
        latest(
          change("description", type("User")),
          change("deprecation", member("User", "email")),
        ),
      ),
    ).toHaveLength(0);
  });

  test("ignores directive and schema paths", () => {
    expect(
      flat(
        latest(
          change("added", { kind: "directive", directive: "auth" }),
          change("changed", { kind: "schema" }),
        ),
      ),
    ).toHaveLength(0);
  });

  test("skips changes without a change path or a category", () => {
    expect(
      flat(latest(change("added", undefined), change(undefined, type("User")))),
    ).toHaveLength(0);
  });

  test("returns an empty index for no entries", () => {
    expect(flat(buildChangeBadgeIndex([]))).toHaveLength(0);
  });

  test("returns an empty index when the only entry is initial", () => {
    expect(
      flat(
        buildChangeBadgeIndex([
          { ...entry(change("added", type("User"))), initial: true },
        ]),
      ),
    ).toHaveLength(0);
  });

  test("returns an empty index when the initial entry is the newest with changes", () => {
    expect(
      flat(
        buildChangeBadgeIndex([
          entry(),
          { ...entry(change("added", type("User"))), initial: true },
        ]),
      ),
    ).toHaveLength(0);
  });

  test("badges a single entry that was not compared against an empty schema", () => {
    expect(
      flat(buildChangeBadgeIndex([entry(change("added", type("User")))])),
    ).toStrictEqual([["User", "new"]]);
  });

  test("uses the newest entry that has changes", () => {
    const index = buildChangeBadgeIndex([
      entry(),
      entry(change("added", type("Newer"))),
      entry(change("added", type("Older"))),
    ]);
    expect(flat(index)).toStrictEqual([["Newer", "new"]]);
  });

  test("ignores older entries", () => {
    const index = buildChangeBadgeIndex([
      entry(change("changed", type("User"))),
      entry(change("added", type("Post"))),
      entry(change("added", type("Base"))),
    ]);
    expect(flat(index)).toStrictEqual([["User", "updated"]]);
  });
});
