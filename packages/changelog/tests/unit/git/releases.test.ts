import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import { loadSchema } from "@graphql-tools/load";

import { computeReleaseInfo } from "../../../src/git/releases";
import { getGitSource, getGitSourceEntries } from "../../../src/git/source";
import { compareSchemas } from "@graphql-markdown/diff";

const git = (cwd: string, ...args: string[]): string => {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
};

describe("release membership", () => {
  let dir: string;
  let tmpDir: string;
  let counter: number;

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), "gqlmd-rel-")));
    tmpDir = await realpath(await mkdtemp(join(tmpdir(), "gqlmd-rel-cache-")));
    counter = 0;
    git(dir, "init", "-q", "-b", "main");
    git(dir, "config", "user.email", "test@example.com");
    git(dir, "config", "user.name", "Test");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(tmpDir, { recursive: true, force: true });
  });

  /** Commits a schema change (a new Query field). */
  const schemaCommit = async (): Promise<string> => {
    counter++;
    const fields = Array.from({ length: counter }, (_, i) => {
      return `f${i}: Int`;
    });
    await writeFile(
      join(dir, "schema.graphql"),
      `type Query { ${fields.join(", ")} }\n`,
    );
    git(dir, "add", ".");
    git(dir, "commit", "-qm", `schema ${counter}`);
    return git(dir, "rev-parse", "HEAD");
  };

  /** Commits a non-schema file. */
  const docsCommit = async (): Promise<string> => {
    counter++;
    await writeFile(join(dir, "README.md"), `docs ${counter}\n`);
    git(dir, "add", ".");
    git(dir, "commit", "-qm", `docs ${counter}`);
    return git(dir, "rev-parse", "HEAD");
  };

  const source = async (labels: "dates" | "tags" = "tags") => {
    const schema = await loadSchema(join(dir, "schema.graphql"), {
      loaders: [new GraphQLFileLoader()],
    });
    return getGitSource({
      config: { labels },
      schema,
      schemaPaths: ["schema.graphql"],
      tmpDir,
      compare: compareSchemas,
      compareOptions: undefined,
      cwd: dir,
      maxEntries: 100,
    });
  };

  const releases = (entries: { ref: string; release?: string }[]) => {
    return Object.fromEntries(
      entries.map((e) => {
        return [e.ref, e.release];
      }),
    );
  };

  test("maps entries to the earliest containing tag, tag on a non-schema commit, untagged tail", async () => {
    const a = await schemaCommit();
    git(dir, "tag", "v1");
    const b = await schemaCommit();
    const c = await schemaCommit();
    await docsCommit();
    git(dir, "tag", "v2");
    const d = await schemaCommit();
    const result = await source();
    expect(releases(result.entries)).toEqual({
      [a]: "v1",
      [b]: "v2",
      [c]: "v2",
      [d]: undefined,
    });
    expect(result.latestRelease).toBe("v2");
    expect(result.hasTags).toBe(true);
  });

  test("returns no release and no tags for an untagged repository", async () => {
    const a = await schemaCommit();
    const result = await source();
    expect(releases(result.entries)).toEqual({ [a]: undefined });
    expect(result.latestRelease).toBeUndefined();
    expect(result.hasTags).toBe(false);
  });

  test("picks the preferred name when two tags are on one commit", async () => {
    const a = await schemaCommit();
    git(dir, "tag", "v1.9.0");
    git(dir, "tag", "v1.10.0");
    const result = await source();
    expect(releases(result.entries)).toEqual({ [a]: "v1.10.0" });
    expect(result.latestRelease).toBe("v1.10.0");
  });

  test("orders tags by ancestry, not by name", async () => {
    const a = await schemaCommit();
    git(dir, "tag", "v9");
    const b = await schemaCommit();
    git(dir, "tag", "v1");
    const result = await source();
    expect(releases(result.entries)).toEqual({ [a]: "v9", [b]: "v1" });
    expect(result.latestRelease).toBe("v1");
  });

  test("a tag on a merge commit contains the merged side commits", async () => {
    await schemaCommit();
    git(dir, "tag", "v1");
    git(dir, "checkout", "-q", "-b", "side");
    const side = await docsCommit();
    git(dir, "checkout", "-q", "main");
    const main = await schemaCommit();
    git(dir, "merge", "-q", "--no-ff", "-m", "merge", "side");
    git(dir, "tag", "v2");
    const after = await schemaCommit();
    const result = await source();
    const map = releases(result.entries);
    expect(map[main]).toBe("v2");
    expect(map[after]).toBeUndefined();
    const info = await computeReleaseInfo(dir);
    expect(info.releaseByCommit.get(side)).toBe("v2");
    expect(info.latestRelease).toBe("v2");
  });

  test("ignores a tag on a side branch not reachable from HEAD", async () => {
    const a = await schemaCommit();
    git(dir, "checkout", "-q", "-b", "hotfix");
    await docsCommit();
    git(dir, "tag", "v-hotfix");
    git(dir, "checkout", "-q", "main");
    const b = await schemaCommit();
    const result = await source();
    expect(releases(result.entries)).toEqual({
      [a]: undefined,
      [b]: undefined,
    });
    expect(result.latestRelease).toBeUndefined();
    expect(result.hasTags).toBe(false);
  });

  test("works with labels dates", async () => {
    const a = await schemaCommit();
    git(dir, "tag", "v1");
    const b = await schemaCommit();
    const result = await source("dates");
    expect(releases(result.entries)).toEqual({ [a]: "v1", [b]: undefined });
    expect(
      result.entries.find((e) => {
        return e.ref === a;
      })?.label,
    ).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("keeps getGitSourceEntries returning the entries and caches the release", async () => {
    const a = await schemaCommit();
    git(dir, "tag", "v1");
    const schema = await loadSchema(join(dir, "schema.graphql"), {
      loaders: [new GraphQLFileLoader()],
    });
    const options = {
      config: {},
      schema,
      schemaPaths: ["schema.graphql"],
      tmpDir,
      compare: compareSchemas,
      compareOptions: undefined,
      cwd: dir,
      maxEntries: 100,
    };
    const first = await getGitSourceEntries(options);
    expect(releases(first)).toEqual({ [a]: "v1" });
    const cacheDir = join(tmpDir, "changelog");
    const [file] = (await readdir(cacheDir)).filter((n) => {
      return n.startsWith("history-");
    });
    const cache = JSON.parse(
      await readFile(join(cacheDir, file as string), "utf8"),
    ) as { version: number; entries: { ref: string; release?: string }[] };
    expect(cache.version).toBe(4);
    expect(releases(cache.entries)).toEqual({ [a]: "v1" });
    expect(releases(await getGitSourceEntries(options))).toEqual({ [a]: "v1" });
  });
});
