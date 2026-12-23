/**
 * Schema path matching of the git source: tells which repository files belong
 * to the configured schema locations (files, folders, glob patterns and `!`
 * exclusions), the way the GraphQL file loader selects them from disk.
 *
 * The patterns are compiled once, then applied to the paths of every revision.
 *
 * @module
 */

import micromatch from "micromatch";

/** Prefix of an exclusion pattern. */
export const NEGATION_PREFIX: string = "!";

/**
 * Matching options of the schema locations: as for the loader, wildcards do
 * not match hidden files and folders.
 */
const INCLUDE_OPTIONS: micromatch.Options = { dot: false, posix: true };

/** Matching options of the exclusions, which also apply to hidden paths. */
const EXCLUDE_OPTIONS: micromatch.Options = { dot: true, posix: true };

/** Tells which repository-relative paths belong to the schema. */
export interface SchemaMatcher {
  /** Whether the file is selected by a location and by no exclusion. */
  matchesFile: (path: string) => boolean;
  /** Whether the folder may hold selected files. */
  mayContain: (folder: string) => boolean;
}

/** One compiled schema location. */
interface Location {
  /** Static part of the location: every file it selects is under it. */
  base: string;
  /** Whether the location selects the file. */
  selects: (path: string) => boolean;
}

/**
 * Tells whether a path is under a folder, `""` being the repository root.
 *
 * @param path - The path
 * @param folder - The folder
 * @returns `true` when the path is inside the folder
 */
const isUnder = (path: string, folder: string): boolean => {
  return folder === "" || path.startsWith(`${folder}/`);
};

/**
 * Tells whether a path has a hidden segment below a folder.
 *
 * @param path - A path under the folder
 * @param folder - The folder
 * @returns `true` when a segment below the folder starts with a dot
 */
const isHiddenUnder = (path: string, folder: string): boolean => {
  return path
    .slice(folder === "" ? 0 : folder.length + 1)
    .split("/")
    .some((segment) => {
      return segment.startsWith(".");
    });
};

/**
 * Compiles a schema location. It is tried as a literal file or folder first,
 * so a folder whose name holds glob characters still matches.
 *
 * @param location - A repository-relative file, folder or glob
 * @returns The compiled location
 */
const compileLocation = (location: string): Location => {
  const { base, isGlob } = micromatch.scan(location);
  const matches = isGlob
    ? micromatch.matcher(location, INCLUDE_OPTIONS)
    : undefined;
  return {
    base,
    selects: (path: string): boolean => {
      return (
        path === location ||
        (isUnder(path, location) && !isHiddenUnder(path, location)) ||
        matches?.(path) === true
      );
    },
  };
};

/**
 * Compiles an exclusion, applied to a file and to each of its folders: an
 * excluded folder excludes everything in it.
 *
 * @param exclusion - The exclusion pattern, without its `!` prefix
 * @returns A predicate telling whether the exclusion removes a file
 */
const compileExclusion = (exclusion: string): ((path: string) => boolean) => {
  const matches = micromatch.matcher(exclusion, EXCLUDE_OPTIONS);
  return (path: string): boolean => {
    const segments = path.split("/");
    return segments.some((_segment, index) => {
      const ancestor = segments.slice(0, index + 1).join("/");
      return ancestor === exclusion || matches(ancestor);
    });
  };
};

/**
 * Compiles the schema paths of the git source.
 *
 * @param schemaPaths - Repository-relative schema paths, posix separators,
 *   exclusions prefixed with `!`
 * @returns The {@link SchemaMatcher}
 */
export const createSchemaMatcher = (schemaPaths: string[]): SchemaMatcher => {
  const locations: Location[] = [];
  const exclusions: ((path: string) => boolean)[] = [];
  for (const path of schemaPaths) {
    if (path.startsWith(NEGATION_PREFIX)) {
      exclusions.push(compileExclusion(path.slice(NEGATION_PREFIX.length)));
    } else {
      locations.push(compileLocation(path));
    }
  }
  return {
    matchesFile: (path: string): boolean => {
      return (
        locations.some((location) => {
          return location.selects(path);
        }) &&
        !exclusions.some((excludes) => {
          return excludes(path);
        })
      );
    },
    mayContain: (folder: string): boolean => {
      return locations.some(({ base }) => {
        return (
          base === folder || isUnder(base, folder) || isUnder(folder, base)
        );
      });
    },
  };
};
