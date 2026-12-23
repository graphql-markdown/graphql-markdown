// Records the import paths that the published versions of each package expose,
// into tests/ci/released-import-paths.json. The packaging test
// (tests/ci/released-import-paths.packaging.mts) resolves every recorded path,
// so a later change that breaks a published path fails CI.
//
// For every public workspace package, the latest version is read from the npm
// registry, its tarball is downloaded, and the paths of its `exports` map are
// listed. A pattern key such as `./*` is expanded into the files of the tarball
// that its target maps to, so each file is recorded as a concrete path. The
// result is merged with the existing file and sorted: a recorded path is never
// dropped, so paths of older releases that are still recorded keep being
// checked. A package without an `exports` map, or not on npm yet, is skipped
// and its existing entry is kept.
//
// Not recorded: the exported names of each module, which would make the file
// much larger, and the packages that were published before but are no longer
// on npm, whose entries are kept as they are.
//
// Run it once a release is on npm, then commit the updated file:
//   node packages/tooling-config/scripts/released-import-paths.mts
// Needs network access to registry.npmjs.org.
//
// Run directly by Node (>= 22.18) through type stripping, so it must stay
// within erasable syntax: no enums, no parameter properties, no namespaces.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import prettier from "prettier";

export interface ReleasedPackage {
  version: string;
  paths: string[];
}

type Json = Record<string, unknown>;

const REGISTRY_URL = "https://registry.npmjs.org";
const PACKAGE_JSON = "package.json";
const PACKAGE_ROOT_IN_TARBALL = "package";
const TARBALL_FILE = "package.tgz";
const PATTERN_CHAR = "*";
const DEFAULT_CONDITION = "default";
const TYPES_CONDITION = "types";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(scriptDir, "..", "..", "..");
const packagesDir = join(repoRoot, "packages");
const recordFile = join(repoRoot, "tests", "ci", "released-import-paths.json");

const escapeRegExp = (text: string): string => {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// Picks the file of an exports target, preferring the `default` condition.
const pickTarget = (entry: unknown): string | undefined => {
  if (typeof entry === "string") {
    return entry;
  }
  if (entry === null || typeof entry !== "object") {
    return undefined;
  }
  // `types` names declarations, not the file that runs: it is never picked.
  const conditions = Object.entries(entry)
    .filter(([key]) => key !== TYPES_CONDITION)
    .sort(([a], [b]) => {
      return Number(b === DEFAULT_CONDITION) - Number(a === DEFAULT_CONDITION);
    });
  for (const [, value] of conditions) {
    const target = pickTarget(value);
    if (target !== undefined) {
      return target;
    }
  }
  return undefined;
};

// Lists the paths that a pattern key (`./*`) maps to among the tarball files.
// The target has one `*`, so each file matching it gives one path.
export const expandPattern = (
  key: string,
  target: string,
  files: string[],
): string[] => {
  // A target without `*` maps every subpath to one file, so the pattern itself
  // is the path to record; the packaging test resolves it with a probe subpath.
  if (!target.includes(PATTERN_CHAR)) {
    return [key];
  }
  // Node allows one `*` in a key; a target with several would be cut short here.
  if (
    key.split(PATTERN_CHAR).length !== 2 ||
    target.split(PATTERN_CHAR).length !== 2
  ) {
    throw new Error(
      `Unsupported pattern "${key}" -> "${target}": use one "*" in the key and one in the target.`,
    );
  }
  const [keyPrefix, keySuffix] = key.split(PATTERN_CHAR) as [string, string];
  const [targetPrefix, targetSuffix] = target
    .replace(/^\.\//, "")
    .split(PATTERN_CHAR) as [string, string];
  const matcher = new RegExp(
    `^${escapeRegExp(targetPrefix)}(.+)${escapeRegExp(targetSuffix)}$`,
  );
  return files.flatMap((file) => {
    const match = matcher.exec(file);
    return match === null ? [] : [`${keyPrefix}${match[1]}${keySuffix}`];
  });
};

// Whether a `types` or `default` target of an exports map is missing from the
// package directory. A target without `*` must exist. A target with `*` must
// match at least one file under the directory before its `*` (up to the last
// `/`), so `./dist/foo-*.d.ts` looks in `dist/`.
export const isMissingTarget = (dir: string, target: string): boolean => {
  const file = target.replace(/^\.\//, "");
  if (!file.includes(PATTERN_CHAR)) {
    return !existsSync(join(dir, file));
  }
  if (file.split(PATTERN_CHAR).length !== 2) {
    throw new Error(`Unsupported target "${target}": use one "*" in a target.`);
  }
  const [prefix, suffix] = file.split(PATTERN_CHAR) as [string, string];
  const folder = prefix.slice(0, prefix.lastIndexOf("/") + 1);
  const base = join(dir, folder);
  if (!existsSync(base)) {
    return true;
  }
  const matcher = new RegExp(
    `^${escapeRegExp(prefix)}.+${escapeRegExp(suffix)}$`,
  );
  const files = readdirSync(base, { recursive: true }).map((entry) => {
    return `${folder}${String(entry).split(sep).join("/")}`;
  });
  return !files.some((entry) => {
    return matcher.test(entry);
  });
};

// Whether a subpath is covered by an exports key: the key itself, or a pattern
// key whose `*` stands for any text.
const isCoveredBy = (key: string, path: string): boolean => {
  if (!key.includes(PATTERN_CHAR)) {
    return key === path;
  }
  const [prefix, suffix] = key.split(PATTERN_CHAR) as [string, string];
  return (
    path.length >= prefix.length + suffix.length &&
    path.startsWith(prefix) &&
    path.endsWith(suffix)
  );
};

// The key Node resolves a subpath through: the exact key if there is one, else
// the pattern key with the longest prefix before its `*`, then the longest key
// (as Node's PATTERN_KEY_COMPARE orders them: `./a/*.js` before `./a/*`).
const winningKey = (keys: string[], path: string): string | undefined => {
  if (keys.includes(path)) {
    return path;
  }
  return keys
    .filter((key) => {
      return key.includes(PATTERN_CHAR) && isCoveredBy(key, path);
    })
    .sort((a, b) => {
      return (
        b.indexOf(PATTERN_CHAR) - a.indexOf(PATTERN_CHAR) || b.length - a.length
      );
    })[0];
};

// Lists the import paths of an exports map, expanding its patterns. A key set
// to `null` hides the paths that Node resolves through it, so a more specific
// key that is not null still keeps its own path. Forms the script does not
// understand throw, rather than being recorded wrongly.
export const listExportPaths = (
  exports: unknown,
  files: string[],
): string[] => {
  if (
    exports === null ||
    typeof exports !== "object" ||
    Array.isArray(exports)
  ) {
    throw new Error(
      "Unsupported exports form: expected an object of subpath keys, not a string or an array.",
    );
  }
  const map = exports as Json;
  const keys = Object.keys(map);
  if (!keys.some((key) => key.startsWith("."))) {
    throw new Error(
      'Unsupported exports form: no subpath key starts with "." (top-level conditions are not handled).',
    );
  }
  return keys.flatMap((key) => {
    const entry = map[key];
    if (entry === null) {
      return [];
    }
    if (!key.includes(PATTERN_CHAR)) {
      return [key];
    }
    const target = pickTarget(entry);
    const listed =
      target === undefined ? [] : expandPattern(key, target, files);
    // A path belongs to this key only when Node resolves it through this key.
    return listed.filter((path) => {
      return winningKey(keys, path) === key;
    });
  });
};

// Unions recorded and newly listed paths, sorted and without duplicates.
export const mergePaths = (recorded: string[], listed: string[]): string[] => {
  return [...new Set([...recorded, ...listed])].sort();
};

const readJson = (file: string): Json => {
  return JSON.parse(readFileSync(file, "utf8")) as Json;
};

const readRecord = (): Record<string, ReleasedPackage> => {
  return existsSync(recordFile)
    ? (readJson(recordFile) as Record<string, ReleasedPackage>)
    : {};
};

const publicPackageNames = (): string[] => {
  return readdirSync(packagesDir)
    .map((dir) => {
      return join(packagesDir, dir, PACKAGE_JSON);
    })
    .filter((file) => {
      return existsSync(file) && readJson(file).private !== true;
    })
    .map((file) => {
      return String(readJson(file).name);
    })
    .sort();
};

const fetchLatestManifest = async (name: string): Promise<Json | undefined> => {
  const response = await fetch(
    `${REGISTRY_URL}/${encodeURIComponent(name)}/latest`,
  );
  if (response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    throw new Error(`${name}: registry answered ${response.status}`);
  }
  return (await response.json()) as Json;
};

// Downloads and unpacks the tarball, and returns its files relative to the
// package root, with `/` separators.
const unpackTarball = async (
  manifest: Json,
  workDir: string,
): Promise<string[]> => {
  const dist = manifest.dist as { tarball: string };
  const response = await fetch(dist.tarball);
  if (!response.ok) {
    throw new Error(
      `${String(manifest.name)}: tarball answered ${response.status}`,
    );
  }
  const archive = join(workDir, TARBALL_FILE);
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  execFileSync("tar", ["-xzf", archive, "-C", workDir]);
  const root = join(workDir, PACKAGE_ROOT_IN_TARBALL);
  return readdirSync(root, { recursive: true }).map((entry) => {
    return String(entry).split(sep).join("/");
  });
};

const formatJson = async (value: unknown): Promise<string> => {
  const options = (await prettier.resolveConfig(recordFile)) ?? {};
  return prettier.format(JSON.stringify(value) + "\n", {
    ...options,
    parser: "json",
    filepath: recordFile,
  });
};

const recordPackage = async (
  name: string,
  workDir: string,
): Promise<ReleasedPackage | undefined> => {
  const manifest = await fetchLatestManifest(name);
  if (manifest === undefined) {
    console.log(`${name}: not on npm, skipped`);
    return undefined;
  }
  const files = await unpackTarball(manifest, workDir);
  const pkg = readJson(join(workDir, PACKAGE_ROOT_IN_TARBALL, PACKAGE_JSON));
  if (pkg.exports === undefined) {
    console.log(`${name}: no exports map, skipped`);
    return undefined;
  }
  const paths = listExportPaths(pkg.exports as Json, files);
  console.log(`${name} ${String(manifest.version)}: ${paths.length} paths`);
  return { version: String(manifest.version), paths };
};

const main = async (): Promise<void> => {
  const record = readRecord();
  const next: Record<string, ReleasedPackage> = {};
  const workDir = mkdtempSync(join(tmpdir(), "released-import-paths-"));
  try {
    for (const name of publicPackageNames()) {
      const released = await recordPackage(
        name,
        mkdtempSync(join(workDir, "p-")),
      );
      if (released === undefined) {
        continue;
      }
      next[name] = {
        version: released.version,
        paths: mergePaths(record[name]?.paths ?? [], released.paths),
      };
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  const merged = Object.fromEntries(
    Object.entries({ ...record, ...next }).sort(([a], [b]) => {
      return a < b ? -1 : Number(a > b);
    }),
  );
  writeFileSync(recordFile, await formatJson(merged));
  console.log(`Wrote ${recordFile}`);
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
