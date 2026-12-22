import type {
  ChangeBadgeIndex,
  SchemaChange,
  SchemaChangeCategory,
  SchemaChangePath,
} from "@graphql-markdown/types";

import {
  buildChangeBadgeIndex,
  selectBadgeWindow,
  type BadgeWindowOptions,
} from "../../src/badges";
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

/** Asserts the badges of an index, whatever their order. */
const expectBadges = (
  index: ChangeBadgeIndex,
  expected: readonly (readonly [string, string])[],
): void => {
  expect(flat(index).sort()).toStrictEqual(
    expected
      .map((pair) => {
        return [...pair];
      })
      .sort(),
  );
};

describe("selectBadgeWindow() and the release window", () => {
  const rel = (
    ref: string,
    release: string | undefined,
    ...changes: SchemaChange[]
  ): ChangelogEntry => {
    return {
      ref,
      date: "2026-01-01",
      changes,
      ...(release === undefined ? {} : { release }),
    };
  };
  const options = (
    over: Partial<BadgeWindowOptions> = {},
  ): BadgeWindowOptions => {
    return { latest: "release", latestRelease: "v2", ...over };
  };

  test("entry window is the newest entry with changes", () => {
    const entries = [
      rel("a", undefined),
      rel("b", "v2", change("added", type("B"))),
      rel("c", "v1", change("added", type("C"))),
    ];

    expect(
      selectBadgeWindow(entries, { latest: "entry" }).entries.map((e) => {
        return e.ref;
      }),
    ).toStrictEqual(["b"]);
  });

  test("release window holds the entries of the latest release only", () => {
    const entries = [
      rel("u", undefined, change("added", type("U"))),
      rel("b", "v2", change("added", type("B"))),
      rel("a", "v2", change("added", type("A"))),
      rel("c", "v1", change("added", type("C"))),
    ];

    expect(
      selectBadgeWindow(entries, options()).entries.map((e) => {
        return e.ref;
      }),
    ).toStrictEqual(["b", "a"]);
    expect(
      selectBadgeWindow(
        entries,
        options({ includeUnreleased: true }),
      ).entries.map((e) => {
        return e.ref;
      }),
    ).toStrictEqual(["u", "b", "a"]);
  });

  test("an empty window is reported when the latest tag has no entry", () => {
    const entries = [rel("c", "v1", change("added", type("C")))];

    expect(selectBadgeWindow(entries, options())).toStrictEqual({
      entries: [],
      reason: "empty-release",
    });
    expectBadges(buildChangeBadgeIndex(entries, options()), []);
  });

  test("falls back to the newest entry without a reachable tag", () => {
    const entries = [rel("a", undefined, change("added", type("A")))];
    const window = selectBadgeWindow(entries, {
      latest: "release",
    });

    expect(window.reason).toBe("no-release");
    expect(window.entries).toStrictEqual(entries);
  });

  test.each([
    ["added then changed", ["added", "changed"], [["T", "new"]]],
    ["changed twice", ["changed", "changed"], [["T", "updated"]]],
    ["added then removed", ["added", "removed"], []],
    ["added, removed, added", ["added", "removed", "added"], [["T", "new"]]],
    ["removed then added", ["removed", "added"], [["T", "updated"]]],
    ["changed then removed", ["changed", "removed"], []],
  ] as const)("folds a type %s", (_label, ops, expected) => {
    // ops are applied oldest first, one entry each; entries are newest first
    const entries = ops
      .map((op, i) => {
        return rel(`e${i}`, "v2", change(op, type("T")));
      })
      .reverse();

    expectBadges(buildChangeBadgeIndex(entries, options()), expected);
  });

  test("folds members: new, updated, and the parent type", () => {
    const entries = [
      rel("n", "v2", change("changed", member("User", "name"))),
      rel(
        "o",
        "v2",
        change("added", member("User", "email")),
        change("added", member("Post", "title")),
      ),
      rel("p", "v2", change("removed", member("Post", "title"))),
    ].reverse();

    expectBadges(buildChangeBadgeIndex(entries, options()), [
      ["User", "updated"],
      ["Post", "updated"],
      ["User.name", "updated"],
      ["User.email", "new"],
    ]);
  });

  test("a type new in the window suppresses its member badges", () => {
    const entries = [
      rel("b", "v2", change("added", member("T", "x"))),
      rel("a", "v2", change("added", type("T"))),
    ];

    expectBadges(buildChangeBadgeIndex(entries, options()), [["T", "new"]]);
  });

  test("never badges the changes of an older release", () => {
    const entries = [
      rel("b", "v2", change("changed", type("New"))),
      rel("a", "v1", change("added", type("Old"))),
    ];

    expectBadges(buildChangeBadgeIndex(entries, options()), [
      ["New", "updated"],
    ]);
  });

  test("includeUnreleased badges the changes after the tag", () => {
    const entries = [
      {
        ...rel("h", undefined, change("changed", type("Wip"))),
        label: "Unreleased",
      },
      rel("a", "v2", change("added", type("Rel"))),
    ];

    expectBadges(
      buildChangeBadgeIndex(entries, options({ includeUnreleased: true })),
      [
        ["Wip", "updated"],
        ["Rel", "new"],
      ],
    );
    expectBadges(buildChangeBadgeIndex(entries, options()), [["Rel", "new"]]);
  });

  test("skips the initial entry of the window", () => {
    const entries = [
      { ...rel("a", "v2", change("added", type("T"))), initial: true },
    ];

    expectBadges(buildChangeBadgeIndex(entries, options()), []);
  });

  test("an initial entry alone gives no badge", () => {
    const entries = [
      {
        ...rel(
          "a",
          "v2",
          change("added", type("T")),
          change("added", member("T", "x")),
        ),
        initial: true,
      },
    ];

    expectBadges(buildChangeBadgeIndex(entries, options()), []);
  });

  test("an entity of the initial entry changed later is updated, not new", () => {
    const entries = [
      rel("b", "v2", change("changed", member("T", "x"))),
      {
        ...rel(
          "a",
          "v2",
          change("added", type("T")),
          change("added", member("T", "x")),
          change("added", member("T", "y")),
          change("added", type("Untouched")),
        ),
        initial: true,
      },
    ];

    expectBadges(buildChangeBadgeIndex(entries, options()), [
      ["T", "updated"],
      ["T.x", "updated"],
    ]);
  });

  test("keeps the no-release reason when no entry has a change", () => {
    expect(
      selectBadgeWindow([rel("a", undefined)], { latest: "release" }),
    ).toStrictEqual({ entries: [], reason: "no-release" });
  });
});

describe("buildChangeBadgeIndex() over a release window", () => {
  const options: BadgeWindowOptions = {
    latest: "release",
    latestRelease: "v2",
  };
  const rel = (
    release: string,
    changes: SchemaChange[],
    initial = false,
  ): ChangelogEntry => {
    return { ...entry(...changes), release, ...(initial ? { initial } : {}) };
  };
  /** Folds entries given oldest first, as the window is newest first. */
  const build = (...oldestFirst: ChangelogEntry[]): ChangeBadgeIndex => {
    return buildChangeBadgeIndex([...oldestFirst].reverse(), options);
  };

  test("gives no badge to the entities of the initial entry alone", () => {
    expect(
      flat(
        buildChangeBadgeIndex(
          [
            rel(
              "v2",
              [
                change("added", type("User")),
                change("added", member("User", "id")),
                change("added", argument("Query", "user", "id")),
              ],
              true,
            ),
          ],
          options,
        ),
      ),
    ).toHaveLength(0);
  });

  test("updates an initial entity changed by a later entry", () => {
    const index = build(
      rel("v2", [change("added", type("User"))], true),
      rel("v2", [change("changed", type("User"))]),
    );
    expect(flat(index)).toStrictEqual([["User", "updated"]]);
  });

  test("updates an initial member changed by a later entry", () => {
    const index = build(
      rel("v2", [change("added", type("User"))], true),
      rel("v2", [change("added", member("User", "id"))]),
      rel("v2", [change("changed", member("User", "id"))]),
    );
    expect(index.types.get("User")).toBe("updated");
    expect(index.members.get("User")?.get("id")).toBe("new");
  });

  test("gives no badge to a type removed in the window", () => {
    expect(
      flat(
        build(
          rel("v2", [change("added", type("User"))]),
          rel("v2", [change("removed", type("User"))]),
        ),
      ),
    ).toHaveLength(0);
  });

  test("marks a type removed then re-added as updated", () => {
    const index = build(
      rel("v2", [change("removed", type("User"))]),
      rel("v2", [change("added", type("User"))]),
    );
    expect(flat(index)).toStrictEqual([["User", "updated"]]);
  });

  test("marks a type added, removed then re-added as new", () => {
    const index = build(
      rel("v2", [change("added", type("User"))]),
      rel("v2", [change("removed", type("User"))]),
      rel("v2", [change("added", type("User"))]),
    );
    expect(flat(index)).toStrictEqual([["User", "new"]]);
  });

  test("gives no member badge to a member added then removed", () => {
    const index = build(
      rel("v2", [change("added", member("User", "id"))]),
      rel("v2", [change("removed", member("User", "id"))]),
    );
    expect(index.types.get("User")).toBe("updated");
    expect(index.members.has("User")).toBe(false);
  });

  test("ignores an unknown category", () => {
    expect(
      flat(
        build(
          rel("v2", [change("unknown" as SchemaChangeCategory, type("User"))]),
        ),
      ),
    ).toHaveLength(0);
  });

  test("keeps an argument of the initial entry as an addition", () => {
    const index = build(
      rel("v2", [change("added", argument("Query", "user", "id"))], true),
      rel("v2", [change("changed", member("Query", "user"))]),
    );
    expect(index.members.get("Query")?.get("user")).toBe("updated");
  });
});
