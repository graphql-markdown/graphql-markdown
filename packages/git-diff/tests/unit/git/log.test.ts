import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { walkSchemaCommits } from "../../../src/git/log";
import { createSchemaMatcher } from "../../../src/schema/matcher";

const git = (cwd: string, ...args: string[]): string => {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
};

describe("walkSchemaCommits()", () => {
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

  const walkAll = async (walkBound?: number) => {
    const walk = walkSchemaCommits(
      dir,
      createSchemaMatcher(
        ["a.graphql", "b.graphql"].map((pattern) => {
          return { folder: "", pattern, excluded: false };
        }),
      ),
      undefined,
      {},
      walkBound,
    );
    const shas: string[] = [];
    let step = await walk.next();
    while (step.done !== true) {
      shas.push(step.value.sha);
      step = await walk.next();
    }
    return { shas, ...step.value };
  };

  test("lists every commit within the bound", async () => {
    const result = await walkAll();

    expect(result.shas).toHaveLength(3);
    expect(result.bounded).toBe(false);
  });

  test("stops at the walk bound and reports it", async () => {
    const head = git(dir, "rev-parse", "HEAD");
    const result = await walkAll(1);

    expect(result.shas).toStrictEqual([head]);
    expect(result.bounded).toBe(true);
    expect(result.baselineSha).toBe(git(dir, "rev-parse", "HEAD~1"));
  });
});
