/**
 * Maps the configured schema locations to repository paths: each one is split
 * into a literal repository folder and the pattern the user wrote.
 *
 * @module
 */

import {
  dirname,
  isAbsolute,
  join,
  posix,
  relative,
  resolve,
  sep,
} from "node:path";

import { isUpwardRelative } from "@graphql-markdown/utils";

import { isExclusion, NEGATION_PREFIX, type SchemaPath } from "./matcher.ts";

/** The literal folder and the pattern of a location. */
type SplitLocation = Pick<SchemaPath, "folder" | "pattern">;

/** A URL reduced to its origin: it may embed credentials or secret query params. */
const redactUrl = (url: string): string => {
  try {
    return new URL(url).origin;
  } catch {
    return "<invalid URL>";
  }
};

/**
 * Gets a repository-relative path with posix separators.
 *
 * @param repoRoot - The repository root
 * @param path - An absolute path
 * @returns The relative path, or `undefined` when outside the repository
 */
const toRepoRelative = (repoRoot: string, path: string): string | undefined => {
  const rel = relative(repoRoot, path);
  // Only a real ".." segment escapes the repository: a name merely
  // starting with two dots (e.g. a directory named "..config") is inside.
  if (isUpwardRelative(rel) || isAbsolute(rel)) {
    return undefined;
  }
  return rel.split(sep).join("/");
};

/**
 * Normalizes a pattern, without trailing slash; the current folder is `""`.
 *
 * @param pattern - The pattern, with platform separators
 * @returns The normalized pattern
 */
const normalizePattern = (pattern: string): string => {
  const normalized = posix
    .normalize(pattern.split(sep).join("/") || ".")
    .replace(/\/$/, "");
  return normalized === "." ? "" : normalized;
};

/**
 * Separates the known folder a location starts from and what the user wrote
 * after it: the working directory for a relative location, the working
 * directory or repository root for an absolute one that starts with it.
 *
 * @param repoRoot - The repository root
 * @param cwd - The directory relative locations start from
 * @param location - The location, without any exclusion prefix
 * @returns The starting folder and the rest
 */
const anchor = (
  repoRoot: string,
  cwd: string,
  location: string,
): { base: string; rest: string } => {
  if (!isAbsolute(location)) {
    return { base: cwd, rest: location };
  }
  const base =
    [cwd, repoRoot].find((folder) => {
      return location === folder || location.startsWith(join(folder, sep));
    }) ?? repoRoot;
  return { base, rest: relative(base, location) };
};

/**
 * Splits a schema location.
 *
 * @param repoRoot - The repository root
 * @param cwd - The directory relative locations start from
 * @param location - The location, without any exclusion prefix
 * @returns The split location, or `undefined` when outside the repository
 */
const splitLocation = (
  repoRoot: string,
  cwd: string,
  location: string,
): SplitLocation | undefined => {
  const { base, rest } = anchor(repoRoot, cwd, location);
  let start = base;
  const segments = normalizePattern(rest).split("/");
  while (segments[0] === "..") {
    start = dirname(start);
    segments.shift();
  }
  const folder = toRepoRelative(repoRoot, start);
  if (folder !== undefined) {
    return { folder, pattern: segments.join("/") };
  }
  // The location leaves the repository before coming back into it.
  const whole = toRepoRelative(repoRoot, resolve(base, rest));
  return whole === undefined ? undefined : { folder: "", pattern: whole };
};

/**
 * Maps user-declared schema paths to repository locations for git commands.
 * URLs and paths outside the repository throw: the git source only supports
 * SDL files committed to the repository.
 *
 * @param repoRoot - The repository root
 * @param cwd - The directory the user paths are relative to
 * @param schemaPaths - The user-declared schema paths (globs and `!`
 *   exclusions allowed)
 * @returns The repository locations
 * @throws Error on a URL schema or a path outside the repository
 */
export const resolveRepoPaths = (
  repoRoot: string,
  cwd: string,
  schemaPaths: string[],
): SchemaPath[] => {
  if (schemaPaths.length === 0) {
    throw new Error(
      'The "git" changelog source requires at least one schema path. Use "source: snapshot" for remote or generated schemas.',
    );
  }
  return schemaPaths.flatMap((schemaPath) => {
    const excluded = isExclusion(schemaPath);
    const location = excluded
      ? schemaPath.slice(NEGATION_PREFIX.length)
      : schemaPath;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(location)) {
      throw new Error(
        `The "git" changelog source only supports schema files committed to the repository, got the URL "${redactUrl(location)}". Use "source: snapshot" for remote schemas.`,
      );
    }
    const split = splitLocation(repoRoot, cwd, location);
    if (split !== undefined) {
      const negated = !excluded && schemaPath.startsWith(NEGATION_PREFIX);
      return [{ ...split, excluded, ...(negated ? { negated } : {}) }];
    }
    // An exclusion outside the repository removes nothing from it.
    if (excluded) {
      return [];
    }
    throw new Error(
      `The schema path "${schemaPath}" is outside the git repository. The "git" changelog source requires schema files committed to the repository; use "source: snapshot" otherwise.`,
    );
  });
};
