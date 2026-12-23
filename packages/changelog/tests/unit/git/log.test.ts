import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { listSchemaCommits } from "../../../src/git/log";
import { createSchemaMatcher } from "../../../src/schema/matcher";

const git = (cwd: string, ...args: string[]): string => {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
};

describe("listSchemaCommits walk bound", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), "gqlmd-adapter-")));
    git(dir, "init", "-q", "-b", "main");
    git(dir, "config", "user.email", "test@example.com");
    git(dir, "config", "user.name", "Test");
    for (const [index, file] of [
      "a.graphql",
      "b.graphql",
      "a.graphql",
    ].entries()) {
      await writeFile(join(dir, file), `type Query { f${index}: Int }\n`);
      git(dir, "add", ".");
      git(dir, "commit", "-qm", `c${index}`);
    }
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("keeps every commit and is not truncated within the bound", async () => {
    const result = await listSchemaCommits(
      dir,
      createSchemaMatcher(["a.graphql", "b.graphql"]),
      10,
      undefined,
    );
    expect(result.commits).toHaveLength(3);
    expect(result.truncated).toBe(false);
  });

  test("drops commits beyond the walk bound and reports truncation", async () => {
    const head = git(dir, "rev-parse", "HEAD");
    const result = await listSchemaCommits(
      dir,
      createSchemaMatcher(["a.graphql", "b.graphql"]),
      10,
      undefined,
      1,
    );
    expect(
      result.commits.map((commit) => {
        return commit.sha;
      }),
    ).toEqual([head]);
    expect(result.truncated).toBe(true);
  });
});
