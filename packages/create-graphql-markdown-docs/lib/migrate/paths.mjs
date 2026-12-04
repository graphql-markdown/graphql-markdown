import path from "node:path";

/** Whether a schema entry is a URL rather than a path. */
export const isUrl = (value) => /^https?:\/\//i.test(value);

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
