/**
 * Schema location handling for the git source: turns the configured schema
 * location (as core passes it through) into repository paths.
 *
 * @packageDocumentation
 */
import { log, LogLevel } from "@graphql-markdown/logger";

import { NEGATION_PREFIX } from "./matcher.ts";

/** A URL scheme prefix (`https://`): such a location is not a repository file. */
export const URL_SCHEME: RegExp = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Placeholder logged for a URL that cannot be parsed. */
const UNPARSEABLE_URL = "<url>";

/**
 * Gets the pointers of one configured entry: a string, or the keys of a
 * pointer object, as the schema loader reads them.
 *
 * @param entry - The configured entry
 * @returns The pointers
 */
const toPointers = (entry: unknown): string[] => {
  if (typeof entry === "string") {
    return [entry];
  }
  return typeof entry === "object" && entry !== null ? Object.keys(entry) : [];
};

/**
 * Lists the pointers of a schema location.
 *
 * @param schemaLocation - The schema location as configured: one location or a list
 * @returns The pointers
 */
export const listPointers = (schemaLocation: unknown): string[] => {
  const locations: unknown[] = Array.isArray(schemaLocation)
    ? schemaLocation
    : [schemaLocation];
  return locations.flatMap(toPointers);
};

/**
 * Gets what may be shown of a URL: its origin, as remote schema URLs may embed
 * credentials (userinfo or query parameters) that must not end up in logs.
 *
 * @param url - The URL
 * @returns The origin, or a placeholder for an unparseable URL
 */
export const toUrlOrigin = (url: string): string => {
  try {
    return new URL(url).origin;
  } catch {
    return UNPARSEABLE_URL;
  }
};

/**
 * Normalizes a schema location to a list of file path strings, for the
 * changelog's git source. Other entries are dropped, and URL locations are filtered out with a warning: the git source
 * only supports SDL files committed to the repository, and a single URL
 * mixed into the locations must not kill the whole changelog. Glob patterns
 * and `!` exclusions are kept as is. Exclusions alone select nothing, so they
 * yield no path.
 *
 * @param schemaLocation - The schema location as configured: one location or a list
 * @returns The schema file paths as a string array
 */
export const schemaLocationToPaths = (schemaLocation: unknown): string[] => {
  const paths: string[] = [];
  for (const entry of listPointers(schemaLocation)) {
    if (URL_SCHEME.test(entry)) {
      // Log only the URL origin: see toUrlOrigin.
      const display = toUrlOrigin(entry);
      log(
        `The changelog "git" source skips the URL schema location "${display}": only schema files committed to the repository are supported. Use "source: snapshot" for remote schemas.`,
        LogLevel.warn,
      );
      continue;
    }
    paths.push(entry);
  }
  const selectsFiles = paths.some((path) => {
    return !path.startsWith(NEGATION_PREFIX);
  });
  return selectsFiles ? paths : [];
};
