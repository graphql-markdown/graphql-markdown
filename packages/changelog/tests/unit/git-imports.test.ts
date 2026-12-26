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

  /** Commits the schema in a new repository and loads it from that commit. */
  const loadCommitted = async (sdl: string) => {
    const repo = await mkdtemp(join(dir, "repo-"));
    await writeFile(join(repo, "schema.graphql"), sdl);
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

    return loadRevision(ctx, git("rev-parse", "HEAD"));
  };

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
    await expect(
      loadCommitted(`${line.replace("{dir}", dir)}\ntype Query { a: Int }\n`),
    ).resolves.toBeUndefined();

    expect(vi.mocked(log).mock.lastCall?.[0]).toContain(
      "An #import must be a relative path",
    );
  });

  it.each([
    ['""" An example:\n# import Client from "./client.graphql"\n"""'],
    ['"""\nEscaped \\""" quotes\n# import * from "/etc/hosts"\n"""'],
    ["\"#import * from '/etc/hosts'\""],
  ])("is not read in a description: %s", async (description) => {
    await expect(
      loadCommitted(`${description}\ntype Query { a: Int }\n`),
    ).resolves.toBeDefined();
  });

  it("is refused after a description holding an escaped triple quote", async () => {
    const sdl = [
      '"""\nEscaped \\""" quotes\n"""',
      "type Query { a: Int }",
      `#import * from "${dir}/outside.graphql"`,
    ].join("\n");

    await expect(loadCommitted(sdl)).resolves.toBeUndefined();
    expect(vi.mocked(log).mock.lastCall?.[0]).toContain(
      "An #import must be a relative path",
    );
  });
});
