import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { warn: "warn" } };
});

import { log } from "@graphql-markdown/logger";

import { loadRevision } from "../../src/git/revision";
import { createSchemaMatcher } from "../../src/schema/matcher";
import type { GitContext } from "../../src/types";

describe("an #import of a revision", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), "gqlmd-import-")));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it.each([
    ['#import * from "{dir}/outside.graphql"'],
    ["# import '{dir}/outside.graphql'"],
    ['#import Outside from "require:{dir}/outside.graphql"'],
    ['#import * from "../../outside.graphql"'],
    ['#import * from "pkg/outside.graphql"'],
    ['#import * from "require:{dir}/outside.graphql" from "./schema.graphql"'],
  ])("never leaves the revision: %s", async (line) => {
    const outside = "type Outside { a: Int }\n";
    await writeFile(join(dir, "outside.graphql"), outside);
    // Where a module name would be looked up from the extraction folder.
    await mkdir(join(dir, "node_modules", "pkg"), { recursive: true });
    await writeFile(
      join(dir, "node_modules", "pkg", "outside.graphql"),
      outside,
    );
    const repo = await mkdtemp(join(dir, "repo-"));
    await writeFile(
      join(repo, "schema.graphql"),
      `${line.replace("{dir}", dir)}\ntype Query { a: Int }\n`,
    );
    const git = (...args: string[]): string => {
      return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
    };
    git("init", "-q");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "commit.gpgsign", "false");
    git("add", ".");
    git("commit", "-qm", "schema");
    const ctx = {
      repoRoot: repo,
      workDir: await mkdtemp(join(dir, "work-")),
      matcher: createSchemaMatcher([
        { folder: "", pattern: "schema.graphql", excluded: false },
      ]),
    } as GitContext;

    await expect(
      loadRevision(ctx, git("rev-parse", "HEAD")),
    ).resolves.toBeUndefined();

    expect(vi.mocked(log).mock.lastCall?.[0]).toContain(
      "An #import must be a relative path",
    );
  });
});
