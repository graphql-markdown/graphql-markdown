/**
 * History cache of the git source: the committed history is cached in
 * `<tmpDir>/git-history-cache/`, keyed by repository root + HEAD sha + a config hash
 * (schema paths, labels, entry bound, `since` sha, tag list, diff module
 * and its version or content, and package versions). Reading is fail-soft (any problem is a cache miss),
 * and pruning bounds the cache growth.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readdir, readFile, realpath, rm, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

import { VERSION as DIFF_VERSION } from "@graphql-markdown/diff";
import { log, LogLevel } from "@graphql-markdown/logger";
import type { ChangelogConfig } from "@graphql-markdown/types";
import { fileExists, writeFileAtomically } from "@graphql-markdown/utils";

import { isChangelogEntry } from "../entry/validation.ts";
import type { ChangelogEntry } from "../types.ts";
import { VERSION as DIFF_GIT_VERSION } from "../version.ts";

/**
 * Version of the cache file format; bumped to invalidate old caches.
 * Version 2: entries carry the structured `changePath` and `category` of
 * their changes.
 * Version 3: entries carry the `initial` marker of the entry compared
 * against an empty schema.
 * Version 4: entries carry their `release`, and the file the release summary.
 * Version 5: entries follow the first-parent history.
 * Version 6: entries follow the files selected by the schema locations, and
 * only hold schema changes (but for the initial and tagged revisions).
 * Version 7: the key holds the diff-git package version instead of the
 * changelog one.
 */
const CACHE_VERSION: number = 7;

/**
 * Sub-directory of `tmpDir` holding the changelog cache and scratch data. It
 * must not start with `changelog`: snapshot folders are named `changelog` or
 * `changelog-<id>`, and `tmpDir` can be their parent folder.
 */
export const CACHE_DIR_NAME: string = "git-history-cache";

/** Name prefix of the per-run scratch directories in the cache directory. */
export const WORK_DIR_PREFIX: string = "work-";

/** Length of the sha/hash prefixes used in cache file names. */
const CACHE_KEY_PREFIX_LENGTH: number = 12;

/** A sha/hash prefix as it appears in a history cache file name. */
const CACHE_KEY_PREFIX_PATTERN: string = `[0-9a-f]{${CACHE_KEY_PREFIX_LENGTH}}`;

/** Names of the history cache files (see {@link getCacheFilePath}). */
const HISTORY_FILE_NAME: RegExp = new RegExp(
  String.raw`^history-${CACHE_KEY_PREFIX_PATTERN}-${CACHE_KEY_PREFIX_PATTERN}-${CACHE_KEY_PREFIX_PATTERN}\.json$`,
);

/** Names of the scratch directories: the prefix plus the `mkdtemp` suffix. */
const WORK_DIR_NAME: RegExp = new RegExp(`^${WORK_DIR_PREFIX}[A-Za-z0-9]{6}$`);

/**
 * Maximum number of history cache files kept in the cache directory. Older
 * files are pruned so the cache does not accumulate without bound.
 */
const MAX_CACHE_FILES: number = 10;

/**
 * Age (in milliseconds) after which a leftover `work-*` scratch directory is
 * considered stale (left behind by a crashed run) and pruned: one hour.
 * Younger directories may belong to a concurrent run and are left alone.
 */
const STALE_WORK_DIR_MS: number = 3_600_000;

/**
 * This module file, or `undefined` in ESM (JSR), where `__filename` does not
 * exist.
 */
const CURRENT_FILE: string | undefined =
  typeof __filename === "string" ? __filename : undefined;

/**
 * File name, in the project folder, a package lookup starts from when this
 * module file is unknown. The file does not need to exist.
 */
const PROJECT_LOOKUP_FILE: string = "index.js";

/** Value used in the cache key when a module version cannot be read. */
const UNKNOWN_VERSION: string = "unknown";

/**
 * Module comparing the schemas when `changelog.diff` is not set: its
 * installed versions are fingerprinted like those of a configured module.
 */
const DEFAULT_DIFF_MODULE: string = "@graphql-markdown/diff";

/**
 * Comparison engine of diff modules such as
 * `@graphql-markdown/diff-inspector`: its version is part of the cache key of
 * a module declaring it, since upgrading it alone can change the changes found.
 */
const INSPECTOR_PACKAGE: string = "@graphql-inspector/core";

/** The `package.json` fields read for the cache key. */
interface PackageManifest {
  version?: unknown;
  dependencies?: Record<string, unknown>;
  peerDependencies?: Record<string, unknown>;
}

/** An installed package: its manifest and the manifest real path. */
interface InstalledPackage {
  manifest: PackageManifest;
  file: string;
}

/** The on-disk cache file shape. */
interface ChangelogCacheFile {
  version: number;
  headSha: string;
  configHash: string;
  entries: ChangelogEntry[];
  /** The newest tag reachable from HEAD, when any. */
  latestRelease?: string;
  /** Whether at least one tag is reachable from HEAD. */
  hasTags?: boolean;
}

/** The cached committed history and its release summary. */
export interface CachedHistory {
  /** The committed history entries, newest first. */
  entries: ChangelogEntry[];
  /** The newest tag reachable from HEAD, when any. */
  latestRelease: string | undefined;
  /** Whether at least one tag is reachable from HEAD. */
  hasTags: boolean;
}

/**
 * Tells whether a diff module specifier is a relative or absolute file path
 * (package names and URLs are not).
 *
 * @param specifier - The configured module specifier
 * @returns `true` for a relative (`.`-prefixed) or absolute path
 */
const isFileModuleSpecifier = (specifier: string): boolean => {
  return specifier.startsWith(".") || isAbsolute(specifier);
};

/**
 * Reads a package manifest.
 *
 * @param path - The `package.json` path
 * @returns A promise resolving to the package
 * @throws Error when the file cannot be read or parsed
 */
const readManifest = async (path: string): Promise<InstalledPackage> => {
  const file = await realpath(path);
  const manifest = JSON.parse(await readFile(file, "utf8")) as PackageManifest;
  return { manifest, file };
};

/**
 * Reads an installed package, looked up in the `node_modules` folders Node
 * searches from a file. The `package.json` is read directly, as a package
 * does not have to export it. Without such a folder (Yarn PnP), the module
 * resolver is asked, which finds packages exporting their `package.json`.
 *
 * @param name - The package name
 * @param from - The file the lookup starts from
 * @returns A promise resolving to the package, or `undefined` when it cannot
 *   be read
 */
const readInstalledPackage = async (
  name: string,
  from: string,
): Promise<InstalledPackage | undefined> => {
  const require = createRequire(from);
  for (const directory of require.resolve.paths(name) ?? []) {
    try {
      return await readManifest(join(directory, name, "package.json"));
    } catch {
      // Not installed in this folder: try the next one.
    }
  }
  try {
    return await readManifest(require.resolve(`${name}/package.json`));
  } catch {
    return undefined;
  }
};

/**
 * Returns the version of an installed package, for the cache key.
 *
 * @param installed - The package, when it could be read
 * @returns The version, or `"unknown"`
 */
const getVersion = (installed: InstalledPackage | undefined): string => {
  const version = installed?.manifest.version;
  return typeof version === "string" ? version : UNKNOWN_VERSION;
};

/**
 * Describes the installed version of a package-name diff module and, when the
 * module declares it, of `@graphql-inspector/core` as resolved from the module.
 *
 * @param specifier - The configured module specifier, subpath included
 * @param from - The file the module is looked up from
 * @returns A promise resolving to the versions, `"unknown"` for those that
 *   cannot be read
 */
const describePackageModule = async (
  specifier: string,
  from: string,
): Promise<string> => {
  const segments = specifier.startsWith("@") ? 2 : 1;
  const name = specifier.split("/").slice(0, segments).join("/");
  try {
    const installed = await readInstalledPackage(name, from);
    const version = getVersion(installed);
    const declared = {
      ...installed?.manifest.dependencies,
      ...installed?.manifest.peerDependencies,
    };
    if (installed === undefined || !(INSPECTOR_PACKAGE in declared)) {
      return version;
    }
    const inspector = await readInstalledPackage(
      INSPECTOR_PACKAGE,
      installed.file,
    );
    return `${version} ${INSPECTOR_PACKAGE}@${getVersion(inspector)}`;
  } catch {
    return UNKNOWN_VERSION;
  }
};

/**
 * Fingerprints the diff module for the cache key (best effort), the
 * configured one or `@graphql-markdown/diff` by default: the content hash of
 * a file-path module, so editing it invalidates the cached history, or the
 * installed versions of a package-name module, so upgrading it does. The
 * package is looked up from this package, as core imports it from its own
 * location. In ESM (JSR packages, on Node or Deno), the lookup starts from
 * `cwd` instead, so it only reads packages installed under their own name in
 * the project's `node_modules`. Otherwise (Deno without a `node_modules`
 * folder, or a package installed only as the dependency of another one), the
 * version is `"unknown"` and an upgrade is not seen by the fingerprint. The
 * same applies with Yarn PnP to a diff package that does not export its
 * `package.json`.
 *
 * @param cwd - The directory relative module paths resolve from
 * @param diff - The changelog diff configuration
 * @param resolveFrom - The file a package module is looked up from; defaults
 *   to this module
 * @returns A promise resolving to the fingerprint, or `undefined` for an
 *   unreadable file module
 */
export const hashDiffModule = async (
  cwd: string,
  diff: ChangelogConfig["diff"],
  resolveFrom?: string,
): Promise<string | undefined> => {
  const specifier = diff?.module ?? DEFAULT_DIFF_MODULE;
  if (!isFileModuleSpecifier(specifier)) {
    return describePackageModule(
      specifier,
      resolveFrom ?? CURRENT_FILE ?? join(cwd, PROJECT_LOOKUP_FILE),
    );
  }
  try {
    const content = await readFile(resolve(cwd, specifier));
    return createHash("sha256").update(content).digest("hex");
  } catch {
    return undefined;
  }
};

/**
 * Hashes the inputs that determine the committed history entries, so a
 * change to any of them invalidates the cache. The HEAD sha is part of the
 * cache file name; the resolved `since` sha is hashed so a moved tag
 * invalidates too. The repository root is part of the hash so two
 * repositories sharing the same `tmpDir` never collide on a cache file
 * (cross-repo cache poisoning). The tag list hash makes adding, removing, or
 * moving a tag invalidate the cache, since labels come from tags. The
 * diff-git and diff package versions and the diff module fingerprint (see
 * {@link hashDiffModule}) are hashed too, so upgrading these packages, the
 * diff module or the `@graphql-inspector/core` it declares, or editing a file
 * diff module, recomputes the history. Other dependency upgrades do not. The
 * diff package version is a source constant, so its upgrades are also seen
 * where the fingerprint is `"unknown"` (see {@link hashDiffModule}).
 *
 * @param input - The cache key inputs
 * @returns The hex config hash
 */
export const hashConfig = (input: {
  repoRoot: string;
  sinceSha: string | undefined;
  labels: string;
  schemaPaths: string[];
  maxEntries: number;
  diff: ChangelogConfig["diff"];
  tagsHash: string;
  diffModuleHash: string | undefined;
}): string => {
  return createHash("sha256")
    .update(
      JSON.stringify({
        version: CACHE_VERSION,
        diffGitVersion: DIFF_GIT_VERSION,
        diffVersion: DIFF_VERSION,
        ...input,
      }),
    )
    .digest("hex");
};

/**
 * Tells whether a parsed cache file matches the current cache version, HEAD
 * and configuration.
 *
 * @param parsed - The parsed cache file
 * @param headSha - The current HEAD sha
 * @param configHash - The current config hash
 * @returns `true` when the cache can be reused
 */
const isCacheCurrent = (
  parsed: Partial<ChangelogCacheFile>,
  headSha: string,
  configHash: string,
): boolean => {
  return (
    parsed.version === CACHE_VERSION &&
    parsed.headSha === headSha &&
    parsed.configHash === configHash
  );
};

/**
 * Reads the committed history cache. Any missing, unreadable, or mismatched
 * cache is a cache miss: the cache is disposable derived data, never a
 * source of truth. Entries that fail shape validation are skipped with a
 * warning rather than crashing the render.
 *
 * @param cacheFile - The cache file path
 * @param headSha - The current HEAD sha
 * @param configHash - The current config hash
 * @returns A promise resolving to the cached entries, or `undefined` on a
 *   miss
 */
export const readCache = async (
  cacheFile: string,
  headSha: string,
  configHash: string,
): Promise<CachedHistory | undefined> => {
  if (!(await fileExists(cacheFile))) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(
      await readFile(cacheFile, "utf8"),
    ) as Partial<ChangelogCacheFile>;
    if (
      !isCacheCurrent(parsed, headSha, configHash) ||
      !Array.isArray(parsed.entries) ||
      typeof parsed.hasTags !== "boolean"
    ) {
      return undefined;
    }
    const entries = parsed.entries.filter(isChangelogEntry);
    if (entries.length !== parsed.entries.length) {
      const skipped = parsed.entries.length - entries.length;
      log(
        `The changelog cache contained ${skipped} malformed ${skipped === 1 ? "entry" : "entries"} (skipped); ${entries.length} valid ${entries.length === 1 ? "entry was" : "entries were"} kept.`,
        LogLevel.warn,
      );
    }
    return {
      entries,
      latestRelease:
        typeof parsed.latestRelease === "string"
          ? parsed.latestRelease
          : undefined,
      hasTags: parsed.hasTags,
    };
  } catch {
    return undefined;
  }
};

/**
 * Builds the history cache file path. The repository identity is part of the
 * file name, so two repositories sharing the same tmpDir never collide on a
 * cache file.
 *
 * @param cacheDir - The changelog cache directory
 * @param repoRoot - The repository root
 * @param headSha - The current HEAD sha
 * @param configHash - The current config hash
 * @returns The cache file path
 */
export const getCacheFilePath = (
  cacheDir: string,
  repoRoot: string,
  headSha: string,
  configHash: string,
): string => {
  const repoHash = createHash("sha256")
    .update(repoRoot)
    .digest("hex")
    .slice(0, CACHE_KEY_PREFIX_LENGTH);
  return join(
    cacheDir,
    `history-${repoHash}-${headSha.slice(0, CACHE_KEY_PREFIX_LENGTH)}-${configHash.slice(0, CACHE_KEY_PREFIX_LENGTH)}.json`,
  );
};

/**
 * Writes the committed history cache atomically (same guarantee as the
 * schema reference writes of `@graphql-markdown/diff`).
 *
 * @param cacheFile - The cache file path
 * @param headSha - The HEAD sha the entries were computed at
 * @param configHash - The config hash the entries were computed with
 * @param history - The committed history entries and release summary
 * @returns A promise resolving once the cache is written
 */
export const writeCache = async (
  cacheFile: string,
  headSha: string,
  configHash: string,
  history: CachedHistory,
): Promise<void> => {
  const cache: ChangelogCacheFile = {
    version: CACHE_VERSION,
    headSha,
    configHash,
    entries: history.entries,
    ...(history.latestRelease === undefined
      ? {}
      : { latestRelease: history.latestRelease }),
    hasTags: history.hasTags,
  };
  await writeFileAtomically(cacheFile, JSON.stringify(cache, null, 2));
};

/**
 * Removes a file or directory if it exists, ignoring any error. Used by the
 * best-effort cache pruning, which must never fail the run.
 *
 * @param path - The path to remove
 */
const removeQuietly = async (path: string): Promise<void> => {
  try {
    await rm(path, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup: nothing to do when the removal fails.
  }
};

/**
 * Prunes the cache directory so it does not accumulate without bound:
 * keeps only the {@link MAX_CACHE_FILES} most recent history cache files
 * (by modification time) and deletes older ones, and removes stale `work-*`
 * scratch directories left behind by crashed runs (younger ones may belong
 * to a concurrent run and are left alone). Only names the cache itself
 * creates are removed, so other files are never touched. Best-effort: never
 * throws.
 *
 * @param cacheDir - The changelog cache directory
 * @returns A promise resolving once pruning ran
 */
export const pruneCache = async (cacheDir: string): Promise<void> => {
  try {
    const names = await readdir(cacheDir);
    const now = Date.now();
    await Promise.all(
      names
        .filter((name) => {
          return WORK_DIR_NAME.test(name);
        })
        .map(async (name) => {
          const path = join(cacheDir, name);
          try {
            const stats = await stat(path);
            if (
              stats.isDirectory() &&
              now - stats.mtimeMs > STALE_WORK_DIR_MS
            ) {
              await removeQuietly(path);
            }
          } catch {
            // Already gone: nothing to prune.
          }
        }),
    );
    const historyFiles = names.filter((name) => {
      return HISTORY_FILE_NAME.test(name);
    });
    if (historyFiles.length <= MAX_CACHE_FILES) {
      return;
    }
    const withMtime = await Promise.all(
      historyFiles.map(async (name) => {
        try {
          return { name, mtimeMs: (await stat(join(cacheDir, name))).mtimeMs };
        } catch {
          return { name, mtimeMs: 0 };
        }
      }),
    );
    // Newest first; files beyond the bound are deleted.
    withMtime.sort((a, b) => {
      return b.mtimeMs - a.mtimeMs;
    });
    await Promise.all(
      withMtime.slice(MAX_CACHE_FILES).map(async ({ name }) => {
        await removeQuietly(join(cacheDir, name));
      }),
    );
  } catch {
    // Pruning is best-effort cleanup; never fail the run over it.
  }
};
