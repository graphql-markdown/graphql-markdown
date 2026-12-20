/**
 * Schema location handling for the git source: turns the configured schema
 * location (as core passes it through) into repository paths.
 *
 * @packageDocumentation
 */
import { log, LogLevel } from "@graphql-markdown/logger";

/** Characters that make a path segment a glob pattern. */
const GLOB_CHARACTERS = /[*?[\]{}]/;

/** A URL scheme prefix (`https://`): such a location is not a repository file. */
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Placeholder logged for a URL that cannot be parsed. */
const UNPARSEABLE_URL = "<url>";

/**
 * Reduces a glob schema pointer to its static directory prefix, since the
 * git source matches literal repository paths (file or directory).
 * Non-glob locations are returned unchanged.
 *
 * @param location - A schema location, possibly a glob pattern
 * @returns The location up to (excluding) the first glob segment
 */
const globToStaticPrefix = (location: string): string => {
  if (!GLOB_CHARACTERS.test(location)) {
    return location;
  }
  const segments = location.split("/");
  const firstGlob = segments.findIndex((segment) => {
    return GLOB_CHARACTERS.test(segment);
  });
  const prefix = segments.slice(0, firstGlob).join("/");
  log(
    `The changelog "git" source cannot match the glob "${location}": it uses the directory "${prefix || "."}" instead.`,
    LogLevel.warn,
  );
  return prefix === "" ? "." : prefix;
};

/**
 * Normalizes a schema location to a list of file path strings, for the
 * changelog's git source. Non-string entries (e.g. pointer objects) are
 * dropped, and URL locations are filtered out with a warning: the git source
 * only supports SDL files committed to the repository, and a single URL
 * mixed into the locations must not kill the whole changelog.
 *
 * @param schemaLocation - The schema location as configured: one location or a list
 * @returns The schema file paths as a string array
 */
export const schemaLocationToPaths = (schemaLocation: unknown): string[] => {
  const locations: unknown[] = Array.isArray(schemaLocation)
    ? schemaLocation
    : [schemaLocation];
  const paths: string[] = [];
  for (const entry of locations) {
    if (typeof entry !== "string") {
      continue;
    }
    if (URL_SCHEME.test(entry)) {
      // Log only the URL origin: remote schema URLs may embed credentials
      // (userinfo or query parameters) that must not end up in logs.
      let display = UNPARSEABLE_URL;
      try {
        display = new URL(entry).origin;
      } catch {
        // Unparseable URL: keep the placeholder.
      }
      log(
        `The changelog "git" source skips the URL schema location "${display}": only schema files committed to the repository are supported. Use "source: snapshot" for remote schemas.`,
        LogLevel.warn,
      );
      continue;
    }
    paths.push(globToStaticPrefix(entry));
  }
  return paths;
};
