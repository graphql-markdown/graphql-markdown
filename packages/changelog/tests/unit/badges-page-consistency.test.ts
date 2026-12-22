import type { SchemaChange, SchemaChangePath } from "@graphql-markdown/types";

import {
  buildChangeBadgeIndex,
  selectBadgedEntries,
  type BadgeWindowOptions,
} from "../../src/badges";
import { renderChangelogPage } from "../../src/page";
/** The marker line the page adds to the entries covered by the badges. */
const BADGED_ENTRY_MARKER = "*Latest changes*";
import type { ChangelogEntry } from "../../src/types";

const typePath = (name: string): SchemaChangePath => {
  return { kind: "type", type: name };
};

const added = (path: SchemaChangePath, message: string): SchemaChange => {
  return {
    type: "X",
    message,
    criticality: { level: "SAFE" },
    category: "added",
    changePath: path,
  };
};

const unstructured = (message: string): SchemaChange => {
  return { type: "X", message, criticality: { level: "SAFE" } };
};

const rel = (
  label: string,
  release: string | undefined,
  changes: SchemaChange[],
  extra: Partial<ChangelogEntry> = {},
): ChangelogEntry => {
  return {
    ref: label,
    label,
    date: "2026-01-01",
    changes,
    ...(release === undefined ? {} : { release }),
    ...extra,
  };
};

const bullet = (message: string): string => {
  return `- ${message}`;
};

/** Newest first. `Shared` is touched in v2-a (new) and in the older v1. */
const entries = [
  rel("Unreleased", undefined, [added(typePath("Dee"), "added Dee")]),
  rel("v2-empty", "v2", []),
  rel("v2-b", "v2", [
    added(typePath("Cee"), "added Cee"),
    added({ kind: "member", type: "Aye", member: "field" }, "added Aye.field"),
    unstructured("note without path"),
  ]),
  rel("v2-a", "v2", [added(typePath("Shared"), "added Shared v2")]),
  rel("v1", "v1", [
    added(typePath("Shared"), "added Shared v1"),
    added(typePath("Aye"), "added Aye"),
  ]),
  rel("v0", "v0", [added(typePath("Zero"), "added Zero")], { initial: true }),
];

/** Splits the page into its entry sections, by label. */
const sections = (page: string): Map<string, string[]> => {
  return new Map(
    page
      .split(/^## /m)
      .slice(1)
      .map((section) => {
        const [label = "", ...rest] = section.split("\n");
        return [label, rest];
      }),
  );
};

/** Every `Type` and `Type.member` the index badges. */
const badgedKeys = (options: BadgeWindowOptions): string[] => {
  const index = buildChangeBadgeIndex(entries, options);
  return [
    ...index.types.keys(),
    ...[...index.members].flatMap(([type, members]) => {
      return [...members.keys()].map((member) => {
        return `${type}.${member}`;
      });
    }),
  ].sort();
};

describe("changelog page marks what the badges cover", () => {
  const cases: [string, BadgeWindowOptions, string[]][] = [
    ["entry", { latest: "entry" }, ["Unreleased"]],
    ["release", { latest: "release", latestRelease: "v2" }, ["v2-b", "v2-a"]],
    [
      "release with unreleased",
      { latest: "release", latestRelease: "v2", includeUnreleased: true },
      ["Unreleased", "v2-b", "v2-a"],
    ],
    [
      "empty window (tag without entry)",
      { latest: "release", latestRelease: "v3" },
      [],
    ],
    [
      "no release falls back to the newest entry",
      { latest: "release" },
      ["Unreleased"],
    ],
    ["initial-only window", { latest: "release", latestRelease: "v0" }, []],
  ];

  test.each(cases)("%s", (_name, options, marked) => {
    const page = sections(
      renderChangelogPage(entries, { badges: options, frontMatter: false }),
    );

    const markedLabels = [...page]
      .filter(([, lines]) => {
        return lines.includes(BADGED_ENTRY_MARKER);
      })
      .map(([label]) => {
        return label;
      });
    expect(markedLabels.sort()).toStrictEqual([...marked].sort());
    expect(
      selectBadgedEntries(entries, options)
        .map((entry) => {
          return entry.label;
        })
        .sort(),
    ).toStrictEqual([...marked].sort());

    // Every badged entity (type or member) is a change bullet of a marked
    // entry, and no entry outside the marked ones carries a badged bullet.
    const badged = badgedKeys(options);
    const markedMessages = new Set(
      entries
        .filter((entry) => {
          return marked.includes(entry.label ?? "");
        })
        .flatMap((entry) => {
          return entry.changes
            .filter((change) => {
              return change.changePath !== undefined;
            })
            .flatMap((change) => {
              const path = change.changePath!;
              // A change of a member also marks its type "updated".
              return path.kind === "type"
                ? [path.type]
                : [path.type, `${path.type}.${path.member}`];
            });
        }),
    );
    for (const key of badged) {
      expect(markedMessages.has(key)).toBe(true);
    }
    for (const [label, lines] of page) {
      const entry = entries.find((e) => {
        return e.label === label;
      })!;
      for (const change of entry.changes) {
        const shown = lines.includes(bullet(change.message));
        expect(shown).toBe(true);
      }
      if (!marked.includes(label)) {
        expect(lines).not.toContain(BADGED_ENTRY_MARKER);
      }
    }
  });

  test("an entity touched in a marked and an older unmarked entry", () => {
    const options: BadgeWindowOptions = {
      latest: "release",
      latestRelease: "v2",
    };
    const page = sections(
      renderChangelogPage(entries, { badges: options, frontMatter: false }),
    );

    expect(badgedKeys(options)).toContain("Shared");
    expect(page.get("v2-a")).toContain(BADGED_ENTRY_MARKER);
    expect(page.get("v1")).not.toContain(BADGED_ENTRY_MARKER);
    expect(page.get("v1")).toContain(bullet("added Shared v1"));
  });

  test("members are badged from a marked entry", () => {
    const options: BadgeWindowOptions = {
      latest: "release",
      latestRelease: "v2",
    };

    expect(badgedKeys(options)).toContain("Aye.field");
  });

  test("an entry without changes is never marked", () => {
    const options: BadgeWindowOptions = {
      latest: "release",
      latestRelease: "v2",
    };
    const page = sections(
      renderChangelogPage(entries, { badges: options, frontMatter: false }),
    );

    expect(page.get("v2-empty")).not.toContain(BADGED_ENTRY_MARKER);
    expect(page.get("v2-empty")).toContain("_No changes._");
  });

  test("no badges setting leaves the page unmarked", () => {
    expect(renderChangelogPage(entries, { frontMatter: false })).not.toContain(
      BADGED_ENTRY_MARKER,
    );
  });
});
