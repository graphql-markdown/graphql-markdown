import path from "node:path";

/** Whether a schema entry is a URL rather than a path. */
const isUrl = (value) => /^https?:\/\//i.test(value);

/**
 * Converts a path written relative to `fromDir` into one relative to
 * `projectDir` (posix, `./` prefix). URLs and absolute-looking refs are kept.
 * @param {string} projectDir
 * @param {string} fromDir
 * @param {string} value
 * @returns {string}
 */
export function toProjectPath(projectDir, fromDir, value) {
  if (isUrl(value) || /^(git|github):/i.test(value)) return value;
  const relative = path
    .relative(projectDir, path.resolve(fromDir, value))
    .split(path.sep)
    .join("/");
  if (relative === "") return ".";
  return relative.startsWith("../") ? relative : `./${relative}`;
}

/**
 * Error for a missing config file; names the path tried when one was given.
 * @param {string} label Tool name.
 * @param {string} file Resolved path that was tried.
 * @param {string | undefined} configPath The path given with --from, if any.
 * @param {string} usage How to pass the path, e.g. `--from magidoc:<config path>`.
 * @returns {Error}
 */
export function configNotFound(label, file, configPath, usage) {
  const tried = configPath ? `: ${file}` : "";
  return new Error(`${label} config not found${tried} — pass ${usage}.`);
}
