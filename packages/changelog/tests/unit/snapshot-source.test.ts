import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

vi.mock("@graphql-markdown/logger", () => {
  return {
    log: vi.fn(),
    LogLevel: {
      debug: "debug",
      error: "error",
      info: "info",
      log: "log",
      success: "success",
      warn: "warn",
    },
  };
});

import { log } from "@graphql-markdown/logger";

import { generateChangelog } from "../../src/index";

const logMock = vi.mocked(log);

const entryFile = (date: string): string => {
  return JSON.stringify({
    date,
    sdl: "type Query { a: Int }\n",
    changes: [],
  });
};

describe("generateChangelog with the snapshot source", () => {
  let cwd: string;
  const schema = buildSchema("type Query { a: Int }");

  const generate = async (
    config: Parameters<typeof generateChangelog>[0],
    runtime: Parameters<typeof generateChangelog>[5] = {},
  ) => {
    return generateChangelog(
      { source: "snapshot", file: "snapshots", ...config },
      schema,
      [],
      cwd,
      undefined,
      { cwd, ...runtime },
    );
  };

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "changelog-source-"));
    await rm(join(cwd, "snapshots"), { recursive: true, force: true });
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await rm(cwd, { recursive: true, force: true });
  });

  test("warns about the git-only option `since` with singular wording", async () => {
    await generate({ since: "v1" });
    expect(logMock).toHaveBeenCalledTimes(1);
    expect(logMock).toHaveBeenCalledWith(
      'The changelog option "since" only apply to the "git" source and is ignored for "source: snapshot".',
      "warn",
    );
  });

  test("warns about the git-only option `labels` with singular wording", async () => {
    await generate({ labels: "dates" });
    expect(logMock).toHaveBeenCalledTimes(1);
    expect(logMock).toHaveBeenCalledWith(
      'The changelog option "labels" only apply to the "git" source and is ignored for "source: snapshot".',
      "warn",
    );
  });

  test("warns about both git-only options with plural wording", async () => {
    await generate({ since: "v1", labels: "tags" });
    expect(logMock).toHaveBeenCalledTimes(1);
    expect(logMock).toHaveBeenCalledWith(
      'The changelog options "since" and "labels" only apply to the "git" source and are ignored for "source: snapshot".',
      "warn",
    );
  });

  test("does not warn when no git-only option is set", async () => {
    await generate({});
    expect(logMock).not.toHaveBeenCalled();
  });

  test("caps the entries at runtime.maxEntries, newest kept", async () => {
    const dir = join(cwd, "snapshots");
    await mkdir(dir);
    await writeFile(join(dir, "a.json"), entryFile("2026-01-01"));
    await writeFile(join(dir, "b.json"), entryFile("2026-02-01"));
    await writeFile(join(dir, "c.json"), entryFile("2026-03-01"));
    const entries = await generate({}, { maxEntries: 2 });
    expect(
      entries.map((entry) => {
        return entry.ref;
      }),
    ).toEqual(["c", "b"]);
  });

  test("reads every entry up to the default cap without runtime.maxEntries", async () => {
    const dir = join(cwd, "snapshots");
    await mkdir(dir);
    await writeFile(join(dir, "a.json"), entryFile("2026-01-01"));
    await writeFile(join(dir, "b.json"), entryFile("2026-02-01"));
    const entries = await generate({});
    expect(entries).toHaveLength(2);
  });

  test("never writes to the snapshot directory (read-only build)", async () => {
    const dir = join(cwd, "snapshots");
    await mkdir(dir);
    await writeFile(join(dir, "a.json"), entryFile("2026-01-01"));
    await generate({});
    await generate({});
    expect(await readdir(dir)).toEqual(["a.json"]);
  });

  test("does not create a missing snapshot directory", async () => {
    await generate({});
    expect(await readdir(cwd)).not.toContain("snapshots");
  });
});
