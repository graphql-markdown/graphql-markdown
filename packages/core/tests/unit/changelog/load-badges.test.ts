import { buildSchema } from "graphql";

import type { GraphQLSchema } from "@graphql-markdown/types";
import { log, LogLevel } from "@graphql-markdown/logger";

import {
  loadChangeBadges,
  normalizeBadgesSettings,
} from "../../../src/changelog/badges";
import type { ChangelogEntryLike } from "../../../src/changelog/loader";

vi.mock("@graphql-markdown/logger", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, log: vi.fn() };
});

const { changelogModule } = vi.hoisted(() => {
  return {
    changelogModule: {
      buildChangeBadgeIndex: vi.fn(),
      selectBadgeWindow: vi.fn(),
      buildBadgeIndexFromWindow: vi.fn(),
      MAX_CHANGELOG_ENTRIES: 100,
    } as Record<string, unknown>,
  };
});
vi.mock("../../../src/changelog/loader", () => {
  return {
    loadChangelogModule: vi.fn(async () => {
      return changelogModule;
    }),
  };
});

const schema = buildSchema("type User { id: ID }") as unknown as GraphQLSchema;
const userIndex = {
  types: new Map([["User", "new" as const]]),
  members: new Map(),
};
const entry = (ref: string, release?: string): ChangelogEntryLike => {
  return {
    ref,
    date: "2026-01-01",
    label: ref,
    ...(release === undefined ? {} : { release }),
    changes: [
      {
        type: "X",
        message: "m",
        criticality: { level: "SAFE" },
        changePath: { kind: "type", type: "User" },
        category: "added",
      },
    ],
  } as ChangelogEntryLike;
};
const messages = (level: LogLevel): string[] => {
  return vi
    .mocked(log)
    .mock.calls.filter(([, l]) => {
      return l === level;
    })
    .map(([message]) => {
      return String(message);
    });
};

beforeEach(() => {
  vi.clearAllMocks();
  changelogModule.MAX_CHANGELOG_ENTRIES = 100;
  changelogModule.buildChangeBadgeIndex = vi.fn(() => {
    return userIndex;
  });
  changelogModule.buildBadgeIndexFromWindow = vi.fn(() => {
    return userIndex;
  });
});

describe("normalizeBadgesSettings()", () => {
  test.each([
    [true, { latest: "entry" }],
    [false, undefined],
    [undefined, undefined],
    [
      { latest: "release", includeUnreleased: true },
      { latest: "release", includeUnreleased: true },
    ],
  ] as const)("normalizes %j", (value, expected) => {
    expect(normalizeBadgesSettings(value)).toStrictEqual(expected);
  });
});

describe("loadChangeBadges()", () => {
  test("shows no badge when the option is off", async () => {
    expect(
      await loadChangeBadges({
        config: { badges: false },
        entries: [entry("a")],
        schema,
      }),
    ).toBeUndefined();
  });

  test("builds the entry window with the entries only, and logs the entry", async () => {
    const entries = [entry("a")];
    const badges = await loadChangeBadges({
      config: { badges: true },
      entries,
      schema,
    });

    expect([...(badges?.values() ?? [])]).toStrictEqual(["new"]);
    expect(changelogModule.buildChangeBadgeIndex).toHaveBeenCalledWith(entries);
    expect(messages(LogLevel.info)).toStrictEqual([
      "Change badges: newest entry a",
    ]);
  });

  test("passes the release window and logs release and entry count", async () => {
    const entries = [entry("b", "v2"), entry("a", "v2")];
    changelogModule.selectBadgeWindow = vi.fn(() => {
      return { entries };
    });
    const config = { badges: { latest: "release", includeUnreleased: true } };
    const badges = await loadChangeBadges({
      config: config as never,
      entries,
      schema,
      releaseInfo: { latestRelease: "v2", source: "git" },
    });

    expect(badges?.size).toBe(1);
    expect(changelogModule.selectBadgeWindow).toHaveBeenCalledWith(entries, {
      latest: "release",
      includeUnreleased: true,
      latestRelease: "v2",
    });
    expect(changelogModule.buildBadgeIndexFromWindow).toHaveBeenCalledWith({
      entries,
    });
    expect(messages(LogLevel.info)).toStrictEqual([
      "Change badges: v2 + unreleased (2 entries)",
    ]);
    expect(messages(LogLevel.warn)).toStrictEqual([]);
  });

  test("an empty window is an info, not a warning, and shows no badge", async () => {
    changelogModule.selectBadgeWindow = vi.fn(() => {
      return { entries: [], reason: "empty-release" };
    });
    changelogModule.buildBadgeIndexFromWindow = vi.fn(() => {
      return { types: new Map(), members: new Map() };
    });
    const badges = await loadChangeBadges({
      config: { badges: { latest: "release" } },
      entries: [entry("a", "v1")],
      schema,
      releaseInfo: { latestRelease: "v2", source: "git" },
    });

    expect(badges).toBeUndefined();
    expect(messages(LogLevel.info)).toStrictEqual([
      "Change badges: latest release v2 has no schema change, no badge shown.",
    ]);
    expect(messages(LogLevel.warn)).toStrictEqual([]);
  });

  test.each([
    ["git", "no git tags are reachable"],
    ["snapshot", "the snapshot source has no tags"],
  ] as const)("warns once about the %s fallback", async (source, reason) => {
    changelogModule.selectBadgeWindow = vi.fn(() => {
      return { entries: [entry("a")], reason: "no-release" };
    });
    await loadChangeBadges({
      config: { badges: { latest: "release" } },
      entries: [entry("a")],
      schema,
      releaseInfo: { source },
    });

    expect(messages(LogLevel.warn)).toStrictEqual([
      `Change badges: changelog.badges.latest is "release" but ${reason}; badges follow the newest entry.`,
    ]);
  });

  const releaseWindow = async (
    config: object,
    list: ChangelogEntryLike[],
    cap = 100,
  ): Promise<unknown> => {
    changelogModule.MAX_CHANGELOG_ENTRIES = cap;
    changelogModule.selectBadgeWindow = vi.fn(() => {
      return { entries: list };
    });
    return loadChangeBadges({
      config: config as never,
      entries: list,
      schema,
      releaseInfo: { latestRelease: "v2", source: "git" },
    });
  };

  test("reports changelog.since as an info line, not a warning", async () => {
    await releaseWindow({ badges: { latest: "release" }, since: "v0" }, [
      entry("a", "v2"),
    ]);

    expect(messages(LogLevel.warn)).toStrictEqual([]);
    expect(messages(LogLevel.info)).toContain(
      "Change badges: the window starts at changelog.since (v0); remove changelog.since to cover the whole release.",
    );
  });

  test("warns when the entry cap may truncate the window", async () => {
    await releaseWindow(
      { badges: { latest: "release" } },
      [entry("b", "v2"), entry("a", "v2")],
      2,
    );

    expect(messages(LogLevel.warn)).toStrictEqual([
      "Change badges: the changelog is capped at 2 entries and the latest release may start earlier; raise the cap to cover the whole release.",
    ]);
  });

  test("does not report a truncation when the oldest entry is initial", async () => {
    await releaseWindow(
      { badges: { latest: "release" }, since: "v0" },
      [{ ...entry("a", "v2"), initial: true }],
      1,
    );

    expect(messages(LogLevel.warn)).toStrictEqual([]);
    expect(
      messages(LogLevel.info).filter((line) => {
        return line.includes("changelog.since");
      }),
    ).toStrictEqual([]);
  });

  test("names the missing release information in the fallback warning", async () => {
    changelogModule.selectBadgeWindow = vi.fn(() => {
      return { entries: [], reason: "no-release" };
    });
    await loadChangeBadges({
      config: { badges: { latest: "release" } },
      entries: [entry("a")],
      schema,
    });

    expect(messages(LogLevel.warn)).toStrictEqual([
      'Change badges: changelog.badges.latest is "release" but no release information is available; badges follow the newest entry.',
    ]);
  });

  test("pluralizes a single entry", async () => {
    await releaseWindow({ badges: { latest: "release" } }, [entry("a", "v2")]);

    expect(messages(LogLevel.info)).toStrictEqual([
      "Change badges: v2 (1 entry)",
    ]);
  });
});
