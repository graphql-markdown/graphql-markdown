// Splits the Stryker run of a package into the parallel jobs of mutation.yml and
// puts their results back together, so that a package keeps one score.
//
// A shard mutates its own files only, but its report can also hold results for
// other files: incremental mode keeps the old results of the files it does not
// mutate. `merge` therefore takes from each shard the files assigned to it,
// which is why all shards can restore the same incremental report.
//
// Usage: node mutation-shards.mts files <package> <shard> <shards>
//        node mutation-shards.mts merge <package> <shards> <directory>
//        node mutation-shards.mts score <package>
//        node mutation-shards.mts upload <package>
//
// `files` prints the value of MUTATION_SHARD_FILES. `merge` reads the
// `shard-<n>.json` reports of the directory and writes the report and the
// incremental report of the package. `score` applies the `break` threshold, and
// `upload` sends the report to the Stryker dashboard.
//
// Run directly by Node (>= 22.18) through type stripping, so it must stay
// within erasable syntax: no enums, no parameter properties, no namespaces.

import {
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { calculateMetrics } from "mutation-testing-metrics";

const REPORT = "reports/mutation/mutation.json";
const INCREMENTAL_REPORT = "reports/stryker-incremental.json";
// The default of Stryker's `dashboard.baseUrl`.
const DASHBOARD_URL = "https://dashboard.stryker-mutator.io/api/reports";
const UPLOAD_ATTEMPTS = 3;
// The first status of the server errors: 4xx answers will not get better.
const FIRST_SERVER_ERROR = 500;
// Gives a dashboard that answers with a server error time to recover.
const UPLOAD_RETRY_DELAY_MS = 15_000;
// An upload takes 6 to 14 s alone, and took up to 140 s when 13 ran at once.
// A dashboard that never answers holds the job for 9.5 minutes at most: three
// attempts of 3 minutes and two pauses.
const UPLOAD_TIMEOUT_MS = 180_000;
// Each would be read as glob syntax in a `mutate` pattern. `?` matches any one
// character, so the file still matches; `merge` drops what else it may match.
const GLOB_CHARACTERS = /[*?[\]{}()!+@|]/g;

interface Test {
  id: string;
  name: string;
  location?: { start: { line: number; column: number } };
}

interface Mutant {
  id: string;
  coveredBy?: string[];
  killedBy?: string[];
}

interface Report {
  config?: { mutate?: string[] };
  thresholds?: unknown;
  files: Partial<Record<string, { mutants: Mutant[] }>>;
  testFiles?: Record<string, { source?: string; tests: Test[] }>;
}

interface PackageConfig {
  mutate: string[];
  thresholds: { break: number };
}

export interface SourceFile {
  path: string;
  size: number;
}

/**
 * Greedy split by size: the largest file goes to the lightest shard. The result
 * only depends on the paths and sizes, so every job computes the same one.
 */
export const assignShards = (
  files: readonly SourceFile[],
  count: number,
): string[][] => {
  if (!Number.isInteger(count) || count < 1 || count > files.length) {
    throw new Error(
      `cannot split ${files.length} file(s) in ${count} shard(s) without an empty one`,
    );
  }
  const shards = Array.from({ length: count }, () => {
    return { size: 0, paths: [] as string[] };
  });
  const largestFirst = files.toSorted((a, b) => {
    return b.size - a.size || a.path.localeCompare(b.path, "en");
  });
  for (const { path, size } of largestFirst) {
    // The file count breaks ties, so that empty files cannot starve a shard.
    const [lightest] = shards.toSorted((a, b) => {
      return a.size - b.size || a.paths.length - b.paths.length;
    });
    lightest!.size += size;
    lightest!.paths.push(path);
  }
  return shards.map(({ paths }) => {
    return paths.toSorted();
  });
};

export const toPatterns = (paths: readonly string[]): string[] => {
  return paths.map((path) => {
    return path.replaceAll(GLOB_CHARACTERS, "?");
  });
};

/** The files that the `mutate` setting of a package selects, with their size. */
export const mutableFiles = (
  directory: string,
  patterns: readonly string[],
): SourceFile[] => {
  if (
    patterns.some((pattern) => {
      return pattern.startsWith("!");
    })
  ) {
    throw new Error("negated `mutate` patterns are not supported by shards");
  }
  return globSync([...patterns], { cwd: directory }).map((path) => {
    return {
      path: path.replaceAll("\\", "/"),
      size: statSync(join(directory, path)).size,
    };
  });
};

const testKey = (file: string, { name, location }: Test): string => {
  return JSON.stringify([
    file,
    name,
    location?.start.line,
    location?.start.column,
  ]);
};

/** The ids of merged tests, by the identity a test keeps across reports. */
type TestIds = Map<string, string>;

/**
 * Adds the tests of a report to `testFiles`, and returns the merged id of each
 * test id of that report.
 */
const mergeTests = (
  testFiles: NonNullable<Report["testFiles"]>,
  testIds: TestIds,
  report: Report,
): Map<string, string> => {
  const localIds = new Map<string, string>();
  for (const [file, testFile] of Object.entries(report.testFiles ?? {})) {
    const merged = (testFiles[file] ??= { ...testFile, tests: [] });
    for (const test of testFile.tests) {
      const key = testKey(file, test);
      const id = testIds.get(key) ?? String(testIds.size);
      if (!testIds.has(key)) {
        testIds.set(key, id);
        merged.tests.push({ ...test, id });
      }
      localIds.set(test.id, id);
    }
  }
  return localIds;
};

const renumber = (
  mutant: Mutant,
  id: number,
  testIds: ReadonlyMap<string, string>,
): Mutant => {
  const remap = (ids?: string[]): string[] | undefined => {
    return ids?.flatMap((testId) => {
      return testIds.get(testId) ?? [];
    });
  };
  return {
    ...mutant,
    id: String(id),
    coveredBy: remap(mutant.coveredBy),
    killedBy: remap(mutant.killedBy),
  };
};

/** The report of a shard, if it was produced for the files of that shard. */
const shardReport = (
  reports: readonly Report[],
  index: number,
  paths: readonly string[],
): Report => {
  const report = reports.at(index);
  // Stryker records its options: this proves what the shard has mutated.
  if (!report || !isDeepStrictEqual(report.config?.mutate, toPatterns(paths))) {
    throw new Error(
      `report of shard ${index + 1} is missing or was not produced for its files`,
    );
  }
  return report;
};

/**
 * One report out of those of the shards, in the order of `assignment`. Mutant
 * and test ids are only unique within a report, so they are numbered again.
 */
export const mergeReports = (
  assignment: readonly string[][],
  reports: readonly Report[],
): Report => {
  const files: Report["files"] = {};
  const testFiles: NonNullable<Report["testFiles"]> = {};
  const testIds: TestIds = new Map();
  let mutantCount = 0;
  for (const [index, paths] of assignment.entries()) {
    const report = shardReport(reports, index, paths);
    const localIds = mergeTests(testFiles, testIds, report);
    for (const path of paths) {
      const file = report.files[path];
      if (file) {
        files[path] = {
          ...file,
          mutants: file.mutants.map((mutant) => {
            return renumber(mutant, mutantCount++, localIds);
          }),
        };
      }
    }
  }
  return { ...reports[0]!, files, testFiles };
};

/** The version under which Stryker's dashboard reporter files a Git ref. */
export const dashboardVersion = (ref: string): string => {
  const [, type, ...name] = ref.split("/");
  return type === "pull" ? `PR-${name[0]}` : name.join("/");
};

const packageDirectory = (packageName: string): string => {
  return join("packages", packageName);
};

const readConfig = async (packageName: string): Promise<PackageConfig> => {
  const path = resolve(packageDirectory(packageName), "stryker.conf.mjs");
  const { default: config } = await import(pathToFileURL(path).href);
  return config as PackageConfig;
};

const shardsOf = async (
  packageName: string,
  count: number,
): Promise<string[][]> => {
  const { mutate } = await readConfig(packageName);
  return assignShards(
    mutableFiles(packageDirectory(packageName), mutate),
    count,
  );
};

const readReport = (path: string): Report => {
  return JSON.parse(readFileSync(path, "utf-8")) as Report;
};

/**
 * The reports that the shards left in `directory`. A shard that did not finish
 * has none: it never counts as "no mutants".
 */
export const readShardReports = (
  directory: string,
  count: number,
): Report[] => {
  return Array.from({ length: count }, (_, index) => {
    const path = join(directory, `shard-${index + 1}.json`);
    if (!existsSync(path)) {
      throw new Error(
        `the report of shard ${index + 1} of ${count} is missing: read the log of that job`,
      );
    }
    return readReport(path);
  });
};

const merge = async (
  packageName: string,
  count: number,
  directory: string,
): Promise<void> => {
  const assignment = await shardsOf(packageName, count);
  const reports = readShardReports(directory, count);
  const { mutate, thresholds } = await readConfig(packageName);
  const merged = mergeReports(assignment, reports);
  const content = JSON.stringify({
    ...merged,
    thresholds,
    config: { ...merged.config, mutate, thresholds },
  });
  for (const file of [REPORT, INCREMENTAL_REPORT]) {
    const path = join(packageDirectory(packageName), file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
};

const score = async (packageName: string): Promise<void> => {
  const { thresholds } = await readConfig(packageName);
  const report = readReport(join(packageDirectory(packageName), REPORT));
  const { mutationScore } = calculateMetrics(report.files as never).metrics;
  const message = `Mutation score of ${packageName}: ${mutationScore.toFixed(2)} (break threshold ${thresholds.break})`;
  // Like Stryker, a package without any valid mutant (`NaN`) passes.
  if (mutationScore < thresholds.break) {
    console.log(
      `::error::${message}. Re-run all jobs to test every mutant again.`,
    );
    process.exitCode = 1;
  } else {
    console.log(message);
  }
};

interface UploadFailure {
  reason: string;
  retry: boolean;
}

/** One attempt. A network error or a 5xx answer is worth another one. */
const putReport = async (
  url: string,
  apiKey: string,
  body: string,
): Promise<UploadFailure | undefined> => {
  try {
    const response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-Api-Key": apiKey },
      body,
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
    if (response.ok) {
      return undefined;
    }
    return {
      reason: `${response.status} ${await response.text()}`,
      retry: response.status >= FIRST_SERVER_ERROR,
    };
  } catch (error) {
    return { reason: String(error), retry: true };
  }
};

/** As with Stryker's reporter, a failed upload does not fail the run. */
export const sendReport = async (
  url: string,
  apiKey: string,
  body: string,
): Promise<void> => {
  for (let attempt = 1; attempt <= UPLOAD_ATTEMPTS; attempt++) {
    const failure = await putReport(url, apiKey, body);
    if (!failure) {
      console.log(`Report sent to ${url}`);
      return;
    }
    // An error of `fetch` can quote a header value.
    const reason = failure.reason.replaceAll(apiKey, "***");
    if (!failure.retry || attempt === UPLOAD_ATTEMPTS) {
      console.log(`::warning::Could not upload report to ${url}: ${reason}`);
      return;
    }
    console.log(`Attempt ${attempt} to upload the report failed: ${reason}`);
    await new Promise((done) => {
      setTimeout(done, UPLOAD_RETRY_DELAY_MS);
    });
  }
};

export const upload = async (packageName: string): Promise<void> => {
  const apiKey = process.env.STRYKER_DASHBOARD_API_KEY;
  const { GITHUB_REPOSITORY: repository, GITHUB_REF: ref } = process.env;
  if (!apiKey || !repository || !ref) {
    console.log("No dashboard API key or GitHub context: report not sent.");
    return;
  }
  const url = `${DASHBOARD_URL}/github.com/${repository}/${encodeURIComponent(dashboardVersion(ref))}?module=${encodeURIComponent(packageName)}`;
  await sendReport(
    url,
    apiKey,
    readFileSync(join(packageDirectory(packageName), REPORT), "utf-8"),
  );
};

const printFiles = async (
  packageName: string,
  shard: number,
  count: number,
): Promise<void> => {
  const shards = await shardsOf(packageName, count);
  const paths = shards[shard - 1] as string[] | undefined;
  if (!paths) {
    throw new Error(`there is no shard ${shard} of ${count}`);
  }
  process.stdout.write(`${JSON.stringify(toPatterns(paths))}\n`);
};

interface Command {
  /** Number of arguments after the package name. */
  arity: number;
  run: (packageName: string, args: string[]) => Promise<void>;
}

const COMMANDS = new Map<string, Command>([
  [
    "files",
    {
      arity: 2,
      run: async (packageName, [shard, count]): Promise<void> => {
        return printFiles(packageName, Number(shard), Number(count));
      },
    },
  ],
  [
    "merge",
    {
      arity: 2,
      run: async (packageName, [count, directory]): Promise<void> => {
        return merge(packageName, Number(count), directory!);
      },
    },
  ],
  ["score", { arity: 0, run: score }],
  ["upload", { arity: 0, run: upload }],
]);

const main = async ([name, packageName, ...args]: string[]): Promise<void> => {
  const command = COMMANDS.get(String(name));
  if (command && packageName && args.length === command.arity) {
    await command.run(packageName, args);
  } else {
    console.error(
      "usage: mutation-shards.mts <files|merge|score|upload> <package> [...]",
    );
    process.exitCode = 2;
  }
};

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main(process.argv.slice(2));
}
