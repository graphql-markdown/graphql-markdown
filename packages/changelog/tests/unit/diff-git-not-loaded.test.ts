import { buildSchema } from "graphql";

const diffGit = vi.hoisted(() => {
  return { loaded: false };
});

vi.mock("@graphql-markdown/diff-git", () => {
  diffGit.loaded = true;
  return { getGitHistory: vi.fn() };
});

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { info: "info", warn: "warn" } };
});

import { generateChangelogResult } from "../../src/index";

describe("use of @graphql-markdown/diff-git", () => {
  test("is not loaded for the snapshot source", async () => {
    await generateChangelogResult(
      { source: "snapshot" },
      buildSchema("type Query { a: Int }"),
      [],
      "tmp",
      undefined,
      { instanceId: "never-recorded" },
    );

    expect(diffGit.loaded).toBe(false);
  });
});
