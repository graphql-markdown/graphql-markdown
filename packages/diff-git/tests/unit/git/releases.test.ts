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
import { getGitHistory } from "../../../src/git/source";
import { compareSchemas } from "@graphql-markdown/diff";

/** First commit date of the fixtures, 2025-01-01T00:00:00Z in epoch seconds. */
const FIXTURE_EPOCH_SECONDS = 1_735_689_600;

/** Identifies `compareSchemas`, so that the history is cached. */
const DIFF_MODULE = {
  module: "@graphql-markdown/diff",
  method: "SCHEMA-DIFF",
};

/** Seconds counter: every commit gets a distinct, increasing date. */
let fixtureClock = 0;

const git = (cwd: string, ...args: string[]): string => {
  // Distinct committer dates keep the log order, and so the tie-breaks
  // these tests pin, independent of how fast the commits are created.
  const date = `${FIXTURE_EPOCH_SECONDS + fixtureClock++} +0000`;
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    },
  }).trim();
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
    return getGitHistory({
      labels,
      schema,
      schemaLocation: ["schema.graphql"],
      tmpDir,
      compare: compareSchemas,
      compareModule: DIFF_MODULE,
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
    const info = await computeReleaseInfo(dir, {});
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

  test("keeps returning the entries and caches the release", async () => {
    const a = await schemaCommit();
    git(dir, "tag", "v1");
    const schema = await loadSchema(join(dir, "schema.graphql"), {
      loaders: [new GraphQLFileLoader()],
    });
    const options = {
      schema,
      schemaLocation: ["schema.graphql"],
      tmpDir,
      compare: compareSchemas,
      compareModule: DIFF_MODULE,
      cwd: dir,
      maxEntries: 100,
    };
    const { entries: first } = await getGitHistory(options);
    expect(releases(first)).toEqual({ [a]: "v1" });
    const cacheDir = join(tmpDir, "git-history-cache");
    const [file] = (await readdir(cacheDir)).filter((n) => {
      return n.startsWith("history-");
    });
    const cache = JSON.parse(
      await readFile(join(cacheDir, file as string), "utf8"),
    ) as { version: number; entries: { ref: string; release?: string }[] };
    expect(cache.version).toBe(7);
    expect(releases(cache.entries)).toEqual({ [a]: "v1" });
    expect(releases((await getGitHistory(options)).entries)).toEqual({
      [a]: "v1",
    });
  });

  /** Commits with a fixed committer/author date. */
  const datedDocsCommit = (date: string): string => {
    counter++;
    execFileSync("sh", ["-c", `echo ${counter} > README.md`], { cwd: dir });
    git(dir, "add", ".");
    execFileSync("git", ["commit", "-qm", `docs ${counter}`], {
      cwd: dir,
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
      },
    });
    return git(dir, "rev-parse", "HEAD");
  };

  test("handles clock skew: a child committed before its parent", async () => {
    const parent = datedDocsCommit("2024-06-01T00:00:00Z");
    const child = datedDocsCommit("2024-01-01T00:00:00Z");
    git(dir, "tag", "v1");
    const tip = datedDocsCommit("2024-07-01T00:00:00Z");
    git(dir, "tag", "v2");
    const info = await computeReleaseInfo(dir, {});
    expect(info.releaseByCommit.get(parent)).toBe("v1");
    expect(info.releaseByCommit.get(child)).toBe("v1");
    expect(info.releaseByCommit.get(tip)).toBe("v2");
    expect(info.latestRelease).toBe("v2");
  });

  test("truncates at the walk bound: older tags are not seen", async () => {
    const a = await docsCommit();
    git(dir, "tag", "v1");
    const b = await docsCommit();
    const c = await docsCommit();
    git(dir, "tag", "v2");
    const d = await docsCommit();
    const info = await computeReleaseInfo(dir, {}, 2);
    expect(info.releaseByCommit.get(c)).toBe("v2");
    expect(info.releaseByCommit.get(d)).toBeUndefined();
    expect(info.releaseByCommit.get(b)).toBeUndefined();
    expect(info.releaseByCommit.has(a)).toBe(false);
    expect(info.latestRelease).toBe("v2");
  });

  test("two tags on divergent branches: each side keeps its own tag", async () => {
    const base = await docsCommit();
    git(dir, "checkout", "-q", "-b", "side");
    counter++;
    await writeFile(join(dir, "side.md"), "side\n");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "side");
    const side = git(dir, "rev-parse", "HEAD");
    git(dir, "tag", "v-side");
    git(dir, "checkout", "-q", "main");
    const main = await docsCommit();
    git(dir, "tag", "v-main");
    git(dir, "merge", "-q", "--no-ff", "-m", "merge", "side");
    const info = await computeReleaseInfo(dir, {});
    expect(info.releaseByCommit.get(side)).toBe("v-side");
    expect(info.releaseByCommit.get(main)).toBe("v-main");
    // Rule: the tag later in the children-first order (ties by log position)
    // ranks earliest, so it claims the shared base.
    expect(info.releaseByCommit.get(base)).toBe("v-side");
    expect(info.hasTags).toBe(true);
  });

  test("peels an annotated tag to its commit", async () => {
    const a = await docsCommit();
    git(dir, "tag", "-a", "v1", "-m", "release one");
    const b = await docsCommit();
    const info = await computeReleaseInfo(dir, {});
    expect(info.releaseByCommit.get(a)).toBe("v1");
    expect(info.releaseByCommit.has(b)).toBe(false);
    expect(info.latestRelease).toBe("v1");
  });

  test("ignores a version 3 cache file and rebuilds it, then serves release info from the cache", async () => {
    const a = await schemaCommit();
    git(dir, "tag", "v1");
    await source();
    const cacheDir = join(tmpDir, "git-history-cache");
    const [file] = (await readdir(cacheDir)).filter((n) => {
      return n.startsWith("history-");
    });
    const path = join(cacheDir, file as string);
    const cache = JSON.parse(await readFile(path, "utf8")) as Record<
      string,
      unknown
    >;
    await writeFile(
      path,
      JSON.stringify({
        ...cache,
        version: 3,
        latestRelease: undefined,
        hasTags: undefined,
      }),
    );
    const rebuilt = await source();
    expect(releases(rebuilt.entries)).toEqual({ [a]: "v1" });
    expect(
      (JSON.parse(await readFile(path, "utf8")) as { version: number }).version,
    ).toBe(7);
    const hit = await source();
    expect(releases(hit.entries)).toEqual({ [a]: "v1" });
    expect(hit.latestRelease).toBe("v1");
    expect(hit.hasTags).toBe(true);
  });
});
