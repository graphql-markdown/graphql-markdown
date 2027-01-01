import { buildSchema } from "graphql";

const gitDiff = vi.hoisted(() => {
  return { getGitHistory: vi.fn() };
});

vi.mock("@graphql-markdown/git-diff", () => {
  return { getGitHistory: gitDiff.getGitHistory };
});

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { info: "info", warn: "warn" } };
});

import {
  MAX_CHANGELOG_ENTRIES,
  generateChangelogResult,
} from "../../src/index";

const SCHEMA = buildSchema("type Query { a: Int }");

describe("use of @graphql-markdown/git-diff", () => {
  beforeEach(() => {
    gitDiff.getGitHistory.mockReset().mockResolvedValue({
      entries: [],
      latestRelease: undefined,
      hasTags: false,
    });
  });

  test("gets the options of the default diff module", async () => {
    await generateChangelogResult(
      { since: "v1", labels: "dates" },
      SCHEMA,
      "schema.graphql",
      "tmp",
      undefined,
      { cwd: "/project" },
    );

    expect(gitDiff.getGitHistory).toHaveBeenCalledWith({
      schema: SCHEMA,
      schemaLocation: "schema.graphql",
      tmpDir: "tmp",
      since: "v1",
      labels: "dates",
      compare: undefined,
      compareModule: undefined,
      cwd: "/project",
      maxEntries: MAX_CHANGELOG_ENTRIES,
      isDefaultTmpDir: false,
    });
  });

  test("gets the comparison and configuration of a custom diff module", async () => {
    const compareSchemas = vi.fn();
    const diff = { module: "my-diff", method: "DIFF", options: { a: 1 } };

    await generateChangelogResult(
      { diff },
      SCHEMA,
      "schema.graphql",
      "tmp",
      { compareSchemas },
      { cwd: "/project", maxEntries: 2, isDefaultTmpDir: true },
    );

    expect(gitDiff.getGitHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        compare: compareSchemas,
        compareModule: diff,
        maxEntries: 2,
        isDefaultTmpDir: true,
      }),
    );
  });
});
