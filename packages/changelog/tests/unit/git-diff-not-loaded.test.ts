import { buildSchema } from "graphql";

const gitDiff = vi.hoisted(() => {
  return { loaded: false };
});

vi.mock("@graphql-markdown/git-diff", () => {
  gitDiff.loaded = true;
  return { getGitHistory: vi.fn() };
});

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { info: "info", warn: "warn" } };
});

import { generateChangelogResult } from "../../src/index";

describe("use of @graphql-markdown/git-diff", () => {
  test("is not loaded for the snapshot source", async () => {
    await generateChangelogResult(
      { source: "snapshot" },
      buildSchema("type Query { a: Int }"),
      [],
      "tmp",
      undefined,
      { instanceId: "never-recorded" },
    );

    expect(gitDiff.loaded).toBe(false);
  });
});
