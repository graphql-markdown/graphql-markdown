import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, matchesGlob } from "node:path";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import {
  assignShards,
  dashboardVersion,
  mergeReports,
  mutableFiles,
  readShardReports,
  sendReport,
  toPatterns,
  upload,
  type SourceFile,
} from "../../.github/scripts/mutation-shards.mts";

const sized = (sizes: number[]): SourceFile[] => {
  return sizes.map((size, index) => {
    return { path: `src/${index}.ts`, size };
  });
};

describe("assignShards", () => {
  test("puts every file in exactly one shard, balanced by size", () => {
    const shards = assignShards(sized([10, 70, 30, 40, 20, 50]), 2);

    expect(shards).toStrictEqual([
      ["src/0.ts", "src/1.ts", "src/2.ts"],
      ["src/3.ts", "src/4.ts", "src/5.ts"],
    ]);
  });

  test("does not depend on the order of the files", () => {
    const files = sized([5, 5, 5, 1]);

    expect(assignShards(files.toReversed(), 3)).toStrictEqual(
      assignShards(files, 3),
    );
  });

  test("leaves no shard empty, even with empty files", () => {
    for (const paths of assignShards(sized([0, 0, 0]), 3)) {
      expect(paths).toHaveLength(1);
    }
  });

  test.each([0, 3, 1.5, Number.NaN])(
    "rejects %s shards of 2 files",
    (count) => {
      expect(() => {
        return assignShards(sized([1, 2]), count);
      }).toThrow("shard");
    },
  );
});

describe("mutableFiles", () => {
  const directory = mkdtempSync(join(tmpdir(), "mutation-shards-"));
  mkdirSync(join(directory, "src/deep"), { recursive: true });
  writeFileSync(join(directory, "src/a.ts"), "a");
  writeFileSync(join(directory, "src/deep/new.ts"), "new");
  writeFileSync(join(directory, "src/a.md"), "a");

  afterAll(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  test("lists what the patterns select, with sizes", () => {
    const files = mutableFiles(directory, ["src/**/*.ts"]);

    expect(
      files.toSorted((a, b) => {
        return a.path.localeCompare(b.path);
      }),
    ).toStrictEqual([
      { path: "src/a.ts", size: 1 },
      { path: "src/deep/new.ts", size: 3 },
    ]);
  });

  test("rejects a negated pattern instead of ignoring it", () => {
    expect(() => {
      return mutableFiles(directory, ["!src/a.ts"]);
    }).toThrow("negated");
  });
});

test.each([
  "src/[id].ts",
  "src/{a,b}.ts",
  "src/(group)/@slot.ts",
  "src/a,b!+c.ts",
])("toPatterns keeps %s matching its own pattern", (path) => {
  const [pattern] = toPatterns([path]);

  expect(matchesGlob(path, pattern!)).toBe(true);
});

type Report = Parameters<typeof mergeReports>[1][number];
type Mutant = NonNullable<Report["files"][string]>["mutants"][number] & {
  status: string;
};

describe("mergeReports", () => {
  const mutant = (id: string, status: string, test: string): Mutant => {
    return { id, status, coveredBy: [test], killedBy: [test] };
  };
  const testFile = (...names: [string, string][]): Report["testFiles"] => {
    return {
      "tests/a.test.ts": {
        source: "",
        tests: names.map(([id, name]) => {
          return { id, name };
        }),
      },
    };
  };
  const assignment = [["src/a.ts"], ["src/b.ts", "src/none.ts"]];
  const reports: Report[] = [
    {
      config: { mutate: ["src/a.ts"] },
      files: {
        "src/a.ts": { mutants: [mutant("0", "Killed", "0")] },
        // Kept by incremental mode, although the other shard owns the file.
        "src/b.ts": { mutants: [mutant("old", "Survived", "0")] },
      },
      testFiles: testFile(["0", "first"], ["1", "second"]),
    },
    {
      config: { mutate: ["src/b.ts", "src/none.ts"] },
      files: { "src/b.ts": { mutants: [mutant("0", "Killed", "0")] } },
      testFiles: testFile(["0", "second"], ["1", "first"]),
    },
  ];

  test("takes each file from its shard and numbers the ids again", () => {
    const merged = mergeReports(assignment, reports);

    expect(merged.files).toStrictEqual({
      "src/a.ts": { mutants: [mutant("0", "Killed", "0")] },
      "src/b.ts": { mutants: [mutant("1", "Killed", "1")] },
    });
    expect(merged.testFiles).toStrictEqual(
      testFile(["0", "first"], ["1", "second"]),
    );
  });

  test("fails without the report of a shard", () => {
    expect(() => {
      return mergeReports(assignment, [reports[0]!]);
    }).toThrow("shard 2");
  });

  test("fails on a report produced for other files", () => {
    expect(() => {
      return mergeReports(assignment, [reports[0]!, reports[0]!]);
    }).toThrow("shard 2");
  });
});

test("readShardReports names the shard whose report is missing", () => {
  const directory = mkdtempSync(join(tmpdir(), "mutation-shards-"));
  writeFileSync(join(directory, "shard-1.json"), "{}");
  // What a shard that did not finish leaves behind.
  writeFileSync(join(directory, "shard-2.pending"), "not finished");

  try {
    expect(() => {
      return readShardReports(directory, 2);
    }).toThrow("report of shard 2 of 2 is missing");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test.each([
  ["refs/pull/12/merge", "PR-12"],
  ["refs/heads/main", "main"],
  ["refs/heads/feat/shards", "feat/shards"],
])("dashboardVersion of %s is %s", (ref, version) => {
  expect(dashboardVersion(ref)).toBe(version);
});

describe("upload to the dashboard", () => {
  const url = "https://dashboard.test/report";
  const apiKey = "secret-key";
  const request = vi.fn<typeof fetch>();
  const log = vi.spyOn(console, "log");

  const answer = (status: number): Response => {
    return new Response(`no, ${apiKey}`, { status });
  };
  const send = async (): Promise<string> => {
    const sent = sendReport(url, apiKey, "{}");
    await vi.runAllTimersAsync();
    await sent;
    return log.mock.calls.join("\n");
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", request);
    log.mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    request.mockReset();
    log.mockReset();
  });

  test("sends the report once when it is accepted", async () => {
    request.mockResolvedValue(new Response());

    const output = await send();

    expect(request).toHaveBeenCalledTimes(1);
    expect(output).toBe(`Report sent to ${url}`);
  });

  test.each([
    [
      "a server error",
      (): void => {
        request.mockResolvedValueOnce(answer(500));
      },
    ],
    [
      "a network error",
      (): void => {
        request.mockRejectedValueOnce(new TypeError("fetch failed"));
      },
    ],
    [
      "a timeout",
      (): void => {
        request.mockRejectedValueOnce(
          new DOMException("The operation timed out.", "TimeoutError"),
        );
      },
    ],
  ])("tries again after %s", async (_, fail) => {
    fail();
    request.mockResolvedValueOnce(new Response());

    const output = await send();

    expect(request).toHaveBeenCalledTimes(2);
    const bodies = request.mock.calls.map(([, init]) => {
      return init?.body;
    });
    expect(bodies).toEqual(["{}", "{}"]);
    expect(output).toContain(`Report sent to ${url}`);
    expect(output).not.toContain("::warning::");
  });

  test.each([
    [502, 3],
    [401, 1],
  ])("warns about a %s after %s attempt(s)", async (status, attempts) => {
    request.mockImplementation(async () => {
      return answer(status);
    });

    const output = await send();

    expect(request).toHaveBeenCalledTimes(attempts);
    expect(output).toContain(`::warning::Could not upload report to ${url}`);
    expect(output).not.toContain(apiKey);
  });

  test("sends nothing without an API key", async () => {
    vi.stubEnv("STRYKER_DASHBOARD_API_KEY", "");

    await upload("changelog");

    expect(request).not.toHaveBeenCalled();
  });
});
