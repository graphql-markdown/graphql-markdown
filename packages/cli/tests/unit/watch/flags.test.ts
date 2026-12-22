import { assertWatchFlags, parseWatchInterval } from "../../../src/watch/flags";

vi.mock("@graphql-markdown/core", () => {
  return { MIN_POLL_INTERVAL_SEC: 20 };
});

describe("parseWatchInterval", () => {
  test("parses seconds", () => {
    expect(parseWatchInterval("45")).toBe(45);
  });

  test.each(["abc", "", " ", "Infinity"])("rejects %j", (value) => {
    expect(() => {
      return parseWatchInterval(value);
    }).toThrow(/expects a number of seconds/);
  });
});

describe("parseWatchInterval errors", () => {
  test("throws a commander InvalidArgumentError", () => {
    expect(() => {
      return parseWatchInterval("bad");
    }).toThrow(expect.objectContaining({ code: "commander.invalidArgument" }));
  });
});

describe("assertWatchFlags", () => {
  test("accepts no watch flag at all", () => {
    expect(() => {
      assertWatchFlags({ schema: "./schema.graphql" });
    }).not.toThrow();
  });

  test("accepts --watch alone, with an interval, or with --watch-clean", () => {
    expect(() => {
      assertWatchFlags({ watch: true });
      assertWatchFlags({ watch: true, watchInterval: 20 });
      assertWatchFlags({ watch: true, watchClean: true });
    }).not.toThrow();
  });

  test("rejects --watch-interval without --watch", () => {
    expect(() => {
      assertWatchFlags({ watchInterval: 30 });
    }).toThrow("--watch-interval requires --watch.");
  });

  test("rejects --watch-clean without --watch", () => {
    expect(() => {
      assertWatchFlags({ watchClean: true });
    }).toThrow("--watch-clean requires --watch.");
  });

  test("rejects --watch with --config", () => {
    expect(() => {
      assertWatchFlags({ watch: true, config: true });
    }).toThrow("--watch cannot be used with --config.");
  });

  test("rejects --watch with --print-config", () => {
    expect(() => {
      assertWatchFlags({ watch: true, printConfig: true });
    }).toThrow("--watch cannot be used with --print-config.");
  });

  test("rejects an interval below the minimum", () => {
    expect(() => {
      assertWatchFlags({ watch: true, watchInterval: 19 });
    }).toThrow(/at least 20 seconds, got 19/);
  });

  test("rejects an interval that is not a number", () => {
    expect(() => {
      assertWatchFlags({ watch: true, watchInterval: Number.NaN });
    }).toThrow(/at least 20/);
  });
});
