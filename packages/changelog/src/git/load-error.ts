/**
 * Errors met while loading a revision: tells an invalid schema apart from any
 * other failure, and describes it without filesystem paths.
 *
 * @module
 */

/** Maximum length of the failure reason shown in a warning. */
const MAX_REASON_LENGTH: number = 200;

/** Code of the error raised for an `#import` of a missing file. */
const MISSING_IMPORT_CODE: string = "MODULE_NOT_FOUND";

/** Appended to the reason of a missing `#import`. */
const MISSING_IMPORT_HINT: string =
  ' (an #import must point to a file the "schema" location selects)';

/**
 * Names of the errors the loader raises for an invalid schema: parse errors,
 * the plain errors of the SDL validation and type merging, and a schema with
 * no type.
 */
const INVALID_SCHEMA_ERRORS: ReadonlySet<string> = new Set([
  "Error",
  "GraphQLError",
  "NoTypeDefinitionsFound",
]);

/** Reason shown for a schema with no type, whose message only lists files. */
const NO_TYPE_REASON: string = "The schema files hold no type definition.";

/**
 * A revision whose files cannot be turned into a schema: its cause says why.
 * Only such a revision is skipped, and cached as such.
 */
export class InvalidRevisionError extends Error {
  constructor(cause: unknown) {
    super("The schema of the revision is invalid.", { cause });
    this.name = "InvalidRevisionError";
  }
}

/**
 * Tells whether a load error is a property of the schema itself (parse,
 * validation or missing import), including every error it wraps. Anything
 * else, such as a system error or a crash, is not. Only meant for the errors
 * of the step parsing, merging and building the extracted files.
 *
 * @param error - The load error
 * @returns `true` when the revision is invalid
 */
export const isInvalidSchemaError = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }
  const { code } = error as { code?: unknown };
  if (code === MISSING_IMPORT_CODE) {
    return true;
  }
  // A system or git error carries a code.
  if (typeof code === "string") {
    return false;
  }
  if (error instanceof AggregateError) {
    return error.errors.length > 0 && error.errors.every(isInvalidSchemaError);
  }
  return (
    INVALID_SCHEMA_ERRORS.has(error.name) &&
    (error.cause === undefined || isInvalidSchemaError(error.cause))
  );
};

/**
 * Gets the message of the innermost error: the wrapping errors only repeat
 * the file list.
 *
 * @param error - The load error
 * @returns The first non-empty line of the innermost message
 */
const innerMessageLine = (error: unknown): string => {
  if (error instanceof AggregateError && error.errors.length > 0) {
    return innerMessageLine(error.errors[0]);
  }
  if (error instanceof Error && error.name === "NoTypeDefinitionsFound") {
    return NO_TYPE_REASON;
  }
  const message = error instanceof Error ? error.message : String(error);
  const line = message.split("\n").find((candidate) => {
    return candidate.trim() !== "";
  });
  return line?.trim() ?? "";
};

/**
 * Tells whether a load error is, or wraps, a missing `#import`.
 *
 * @param error - The load error
 * @returns `true` for a missing import
 */
const isMissingImport = (error: unknown): boolean => {
  if (error instanceof AggregateError) {
    return error.errors.some(isMissingImport);
  }
  return (error as { code?: unknown }).code === MISSING_IMPORT_CODE;
};

/**
 * Turns a load error into a one-line reason without filesystem paths or URLs:
 * the known folders are removed first, as their names may hold spaces, then
 * the line is cut at the first word holding a path separator.
 *
 * @param error - The load error
 * @param folders - The folders whose path must not be shown
 * @returns The reason
 */
export const describeLoadError = (
  error: unknown,
  folders: readonly string[],
): string => {
  // Longest first, so a folder holding another one is replaced whole.
  const known = [...folders].sort((a, b) => {
    return b.length - a.length;
  });
  let line = innerMessageLine(error);
  for (const folder of known) {
    line = line.replaceAll(folder, "");
  }
  const words = line.split(" ");
  const firstPath = words.findIndex((word) => {
    return word.includes("/") || word.includes("\\");
  });
  const shown =
    firstPath === -1 ? words : [...words.slice(0, firstPath), "<path>"];
  const hint = isMissingImport(error) ? MISSING_IMPORT_HINT : "";
  return `${shown.join(" ").slice(0, MAX_REASON_LENGTH)}${hint}`;
};
