import { createHash } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

// 16 hex chars (64 bits) keep directory names short while avoiding collisions.
const HASH_LENGTH = 16;

/**
 * Base name of the tool-owned cache folder: `graphql-markdown`, or
 * `graphql-markdown-<uid>` in the OS temp folder.
 */
export const TOOL_CACHE_BASE_NAME = "graphql-markdown";

const nonEmpty = (value: string | undefined): string | undefined => {
  return value === undefined || value === "" ? undefined : value;
};

const absolute = (value: string | undefined): string | undefined => {
  const path = nonEmpty(value);
  return path !== undefined && isAbsolute(path) ? path : undefined;
};

const safeHomedir = (): string => {
  try {
    return homedir();
  } catch {
    return "";
  }
};

/**
 * Resolves the OS per-user cache directory, like `env-paths` without the dependency.
 *
 * @param platform - Node platform, defaults to `process.platform`.
 * @param env - Environment variables, defaults to `process.env`.
 * @param home - Home directory, defaults to `os.homedir()`.
 */
export const resolveCacheDir = (
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string => {
  if (platform === "win32") {
    return nonEmpty(env.LOCALAPPDATA) ?? join(home, "AppData", "Local");
  }
  if (platform === "darwin") {
    return join(home, "Library", "Caches");
  }
  return absolute(env.XDG_CACHE_HOME) ?? join(home, ".cache");
};

/**
 * Stable identifier of an output folder: the same folder always gives the same id.
 *
 * @param outputDir - Folder where the documentation is generated.
 */
export const getOutputDirId = (outputDir: string): string => {
  return createHash("sha256")
    .update(resolve(outputDir))
    .digest("hex")
    .slice(0, HASH_LENGTH);
};

/**
 * Default folder holding the schema reference of a project, private to the current user.
 * Falls back to a per-user folder in the OS temp folder when no home directory can be resolved.
 *
 * @param outputDir - Folder where the documentation is generated.
 * @param platform - Node platform, defaults to `process.platform`.
 * @param env - Environment variables, defaults to `process.env`.
 * @param home - Home directory, defaults to `os.homedir()` (empty when unavailable).
 */
export const getDefaultDiffDir = (
  outputDir: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = safeHomedir(),
): string => {
  const id = getOutputDirId(outputDir);
  if (home === "") {
    // Predictable path in a shared folder, on purpose: the reference must be the
    // same from one run to the next. It is safe because the diff module checks it
    // as the default folder (real directories, owned by the user, not writable by
    // others, from this root down to the leaf); when a check fails nothing is
    // read or written there and the schema is treated as changed.
    const uid = process.getuid?.() ?? "user";
    return join(tmpdir(), `${TOOL_CACHE_BASE_NAME}-${uid}`, "diff", id);
  }
  return join(
    resolveCacheDir(platform, env, home),
    TOOL_CACHE_BASE_NAME,
    "diff",
    id,
  );
};
