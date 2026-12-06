import fs from "node:fs";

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

const BYTES_PER_KIB = 1024; // binary units, as file sizes are usually quoted
const MAX_MIB = 4; // generous for any real config or schema, small enough to refuse a stray huge file

/** Largest config or schema file the migrators read. */
export const MAX_BYTES = MAX_MIB * BYTES_PER_KIB * BYTES_PER_KIB;

/**
 * Text of a file, or undefined when it is missing, not a file, larger than
 * `maxBytes`, unreadable or binary.
 * @param {string} file
 * @param {number} maxBytes
 * @returns {string | undefined}
 */
export function readTextFile(file, maxBytes) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > maxBytes) return undefined;
    const text = fs.readFileSync(file, "utf8");
    return text.includes("\0") ? undefined : text;
  } catch {
    return undefined;
  }
}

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

/** Whether a value is a plain object (not null, not an array). */
export const isPlainObject = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);
