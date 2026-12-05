import { toSchemaRef } from "../target.mjs";

/**
 * Resolver for schema refs written relative to `fromDir`: they come out
 * relative to `projectDir` (posix, `./` prefix); remote refs are kept.
 * @param {string} projectDir
 * @param {string} [fromDir]
 * @returns {(value: string) => string}
 */
export const refResolver =
  (projectDir, fromDir = projectDir) =>
  (value) =>
    toSchemaRef(value, projectDir, fromDir);

/**
 * The notes of the `[applies, note]` rows that apply.
 * @param {Array<[boolean, string]>} rows
 * @returns {string[]}
 */
export const notesFor = (rows) =>
  rows.filter(([applies]) => applies).map(([, note]) => note);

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
