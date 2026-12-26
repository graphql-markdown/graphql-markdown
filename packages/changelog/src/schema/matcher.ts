/**
 * Schema path matching of the git source: tells which repository files belong
 * to the configured schema locations (files, folders, glob patterns and `!`
 * exclusions), the way the GraphQL file loader selects them from disk. Globs
 * are matched with `minimatch`, set up like the glob engine of Node.js, so that
 * every runtime reads the same files.
 *
 * A location is split in a folder, compared literally, and the pattern the
 * user wrote, so that a folder such as `apps/(site)` is never read as a glob.
 *
 * @module
 */

import { posix } from "node:path";

// Stay on minimatch 10: 11 matches extglobs differently from the glob of the
// GraphQL file loader, whose files this module must select.
import { braceExpand, minimatch } from "minimatch";

/** Prefix of an exclusion pattern. */
export const NEGATION_PREFIX: string = "!";

/**
 * Tells whether a location is a `!` exclusion: `!(` starts an extglob pattern.
 *
 * @param location - The location, as configured
 * @returns `true` for an exclusion
 */
export const isExclusion = (location: string): boolean => {
  return location.startsWith(NEGATION_PREFIX) && location.charAt(1) !== "(";
};

/** Characters the loader reads a pattern, rather than a literal path, from. */
const LOADER_GLOB_CHARACTERS: RegExp = /[*?[{\\]/;

/** A character class, which a literal file name may hold too. */
const CHARACTER_CLASS: RegExp = /\[[^/[\]]*\]/;

/**
 * The end of an exclusion removing every file below what precedes it: `**`,
 * `**\/*`, or `**\/*.ext` for the files of one extension.
 */
const WHOLE_TREE_SUFFIX: RegExp = /(?:^|\/)\*\*(?:\/\*(\.[A-Za-z]+)?)?$/;

/**
 * A dot starting a name, at the start of a pattern, of a segment or of an
 * alternative: only such a pattern selects hidden files or folders.
 */
const HIDDEN_NAME: RegExp = /(?:^|[/{(,|])\./;

/** Characters that make a path segment something else than a literal name. */
const DYNAMIC_SEGMENT: RegExp = /[*?[\]{}()\\]/;

/**
 * The options Node.js matches globs with. Its own `path.matchesGlob` is not
 * used: on Bun it matches hidden files and is case-sensitive.
 */
const GLOB_OPTIONS = {
  nocase: process.platform === "darwin" || process.platform === "win32",
  nocaseMagicOnly: true,
  nocomment: true,
  nonegate: true,
  optimizationLevel: 2,
  windowsPathsNoEscape: true,
  platform: "linux",
} as const;

/** One schema location, relative to the repository root. */
export interface SchemaPath {
  /** Folder the pattern is relative to, compared literally; `""` is the root. */
  folder: string;
  /** File, folder or glob written by the user; `""` is the whole folder. */
  pattern: string;
  /** Whether the location is a `!` exclusion. */
  excluded: boolean;
  /** Set on a pattern written with a leading `!`, such as `!(a)`. */
  negated?: boolean;
}

/** Tells which repository-relative paths belong to the schema. */
export interface SchemaMatcher {
  /** Whether the file is selected by a location and by no exclusion. */
  matchesFile: (path: string) => boolean;
  /** Whether the folder may hold selected files. */
  mayContain: (folder: string) => boolean;
  /**
   * Whether a location selects files through the folder: unlike
   * {@link SchemaMatcher.mayContain}, its pattern is taken into account.
   */
  mayReach: (folder: string) => boolean;
  /**
   * Gets the matcher of one revision: without any `!` location, a location
   * naming one of its files is that file only, even when it could be read as a
   * pattern, as in the loader.
   */
  atRevision: (
    hasFile: (path: string) => Promise<boolean>,
  ) => Promise<SchemaMatcher>;
}

/**
 * Tells whether a path holds characters a location would read as a pattern.
 *
 * @param path - A repository-relative path
 * @returns `true` when a location cannot name the path literally
 */
export const hasPatternCharacters = (path: string): boolean => {
  return DYNAMIC_SEGMENT.test(path);
};

/**
 * Formats a schema location for messages.
 *
 * @param path - The schema location
 * @returns The location relative to the repository root, `.` for the root
 */
export const formatSchemaPath = ({
  folder,
  pattern,
  excluded,
}: SchemaPath): string => {
  const location = posix.join(folder, pattern);
  return excluded ? `${NEGATION_PREFIX}${location}` : location;
};

/**
 * Tells whether a path is under a folder, `""` being the root.
 *
 * @param path - The path
 * @param folder - The folder
 * @returns `true` when the path is inside the folder
 */
const isUnder = (path: string, folder: string): boolean => {
  return folder === "" || path.startsWith(`${folder}/`);
};

/**
 * Gets a path relative to the folder of a location.
 *
 * @param path - A repository-relative path
 * @param folder - The folder
 * @returns The path below the folder, or `undefined` when it is not inside
 */
const below = (path: string, folder: string): string | undefined => {
  if (!isUnder(path, folder)) {
    return undefined;
  }
  return folder === "" ? path : path.slice(folder.length + 1);
};

/**
 * Matches a path against a pattern. The glob engine is only asked for
 * patterns, never for literal names. With any `!` location, the loader reads a
 * path holding a character class as a pattern only.
 *
 * @param path - A path relative to the folder of the location
 * @param pattern - The pattern written by the user
 * @param globbed - Whether any location starts with `!`
 * @returns `true` when they match
 */
const matchesPattern = (
  path: string,
  pattern: string,
  globbed: boolean,
): boolean => {
  return (
    (path === pattern && !(globbed && CHARACTER_CLASS.test(pattern))) ||
    (DYNAMIC_SEGMENT.test(pattern) && minimatch(path, pattern, GLOB_OPTIONS))
  );
};

/**
 * Tells whether a location selects a file: by its pattern, or, like the
 * loader, as part of a folder, whose hidden content is left out.
 *
 * @param path - The location
 * @param file - A repository-relative file
 * @param globbed - Whether any location starts with `!`
 * @returns `true` when the file is selected
 */
const selects = (
  { folder, pattern }: SchemaPath,
  file: string,
  globbed: boolean,
): boolean => {
  const rest = below(file, folder);
  if (rest === undefined) {
    return false;
  }
  if (matchesPattern(rest, pattern, globbed)) {
    return true;
  }
  const inside = LOADER_GLOB_CHARACTERS.test(pattern)
    ? undefined
    : below(rest, pattern);
  return (
    inside !== undefined &&
    !inside.split("/").some((segment) => {
      return segment.startsWith(".");
    })
  );
};

/**
 * Gets how an exclusion compares a path: as a pattern only when it holds
 * pattern characters, as in the loader.
 *
 * @param pattern - The exclusion, as written
 * @returns A test of a path relative to the folder of the exclusion
 */
const exclusionTest = (pattern: string): ((path: string) => boolean) => {
  return DYNAMIC_SEGMENT.test(pattern)
    ? (path: string): boolean => {
        return minimatch(path, pattern, GLOB_OPTIONS);
      }
    : (path: string): boolean => {
        return path === pattern;
      };
};

/**
 * Gets each folder a path goes through, followed by the path itself.
 *
 * @param path - A relative path, when there is one
 * @returns The leading paths, shortest first
 */
const leadingPaths = (path: string | undefined): string[] => {
  const segments = path?.split("/") ?? [];
  return segments.map((_segment, index) => {
    return segments.slice(0, index + 1).join("/");
  });
};

/**
 * Tells whether an exclusion removes a file. As in the loader, an excluded
 * folder excludes its content, so each folder of the file is tested too, with
 * and without a trailing slash (`!s/!(x)` removes `s/` itself).
 *
 * @param path - The exclusion
 * @param file - A repository-relative file
 * @returns `true` when the file is excluded
 */
const excludes = ({ folder, pattern }: SchemaPath, file: string): boolean => {
  const matches = exclusionTest(pattern);
  return leadingPaths(below(file, folder)).some((path, index, paths) => {
    const isFolder = index < paths.length - 1;
    return matches(path) || (isFolder && matches(`${path}/`));
  });
};

/**
 * Tells whether no segment is hidden.
 *
 * @param path - A relative path
 * @returns `true` when no name starts with a dot
 */
const isVisible = (path: string): boolean => {
  return !path.split("/").some((segment) => {
    return segment.startsWith(".");
  });
};

/**
 * Tells whether a glob can select a file below a folder: each folder name
 * matches its part of the pattern, and a part is left for the file. From a
 * `**` on, a hidden folder has to be named by one of the parts that follow it.
 *
 * @param segments - The folder names
 * @param parts - The segments of the pattern
 * @returns `true` when the folder is on the way of the pattern
 */
const isOnTheWay = (segments: string[], parts: string[]): boolean => {
  return segments.every((segment, index) => {
    const globstar = parts.indexOf("**");
    if (globstar !== -1 && index >= globstar) {
      return (
        !segment.startsWith(".") ||
        parts.slice(globstar + 1, -1).some((part) => {
          return matchesPattern(segment, part, false);
        })
      );
    }
    return (
      index < parts.length - 1 &&
      matchesPattern(segment, parts[index] ?? "", false)
    );
  });
};

/**
 * Tells whether a folder is inside the folder a literal location names.
 *
 * @param rest - The folder, relative to the folder of the location
 * @param pattern - The pattern written by the user
 * @returns `true` when its files are selected as folder content
 */
const isInLocationFolder = (rest: string, pattern: string): boolean => {
  if (LOADER_GLOB_CHARACTERS.test(pattern)) {
    return false;
  }
  const inside = pattern === "" ? rest : below(rest, pattern);
  return inside !== undefined && isVisible(inside);
};

/**
 * Tells whether a location selects files through a folder.
 *
 * @param path - The location
 * @param folder - A repository-relative folder
 * @returns `true` when files below the folder can be selected
 */
const reaches = (
  { folder: base, pattern }: SchemaPath,
  folder: string,
): boolean => {
  // The location starts inside the folder.
  if (base === folder || isUnder(base, folder)) {
    return true;
  }
  const rest = below(folder, base);
  if (rest === undefined) {
    return false;
  }
  const isOnLiteralPath = rest === pattern || isUnder(pattern, rest);
  if (isOnLiteralPath || isInLocationFolder(rest, pattern)) {
    return true;
  }
  return braceExpand(pattern).some((expanded) => {
    return isOnTheWay(rest.split("/"), expanded.split("/"));
  });
};

/**
 * Tells whether an exclusion removes everything the locations could select
 * below a folder.
 *
 * @param exclusion - The exclusion
 * @param folder - A repository-relative folder
 * @param locations - The locations selecting files through the folder
 * @returns `true` when nothing below the folder is left
 */
const excludesBelow = (
  exclusion: SchemaPath,
  folder: string,
  locations: SchemaPath[],
): boolean => {
  const suffix = WHOLE_TREE_SUFFIX.exec(exclusion.pattern);
  if (suffix === null) {
    return false;
  }
  const extension = suffix.at(1);
  const isNarrower =
    extension !== undefined &&
    !locations.every(({ pattern }) => {
      return pattern.endsWith(`*${extension}`);
    });
  if (isNarrower) {
    return false;
  }
  const head = exclusion.pattern.slice(0, suffix.index);
  // Only a folder excluded as a whole takes its hidden content with it:
  // `**/*`, or a `**` without a folder before it, leaves hidden names.
  const keepsHidden = head === "" || !suffix[0].endsWith("**");
  const selectsHidden = locations.some(({ pattern }) => {
    return HIDDEN_NAME.test(pattern);
  });
  if (keepsHidden && selectsHidden) {
    return false;
  }
  // The head has to name a folder: matched with a trailing slash, `s/!(x)`
  // would also name `s` itself, though `s/!(x)/**` keeps the files of `s/x`.
  return head === ""
    ? folder === exclusion.folder || isUnder(folder, exclusion.folder)
    : leadingPaths(below(folder, exclusion.folder)).some(exclusionTest(head));
};

/**
 * Gets the static part of a location: every file it selects is under it.
 *
 * @param path - The location
 * @returns The folder followed by the leading literal segments of the pattern
 */
const staticBase = ({ folder, pattern }: SchemaPath): string => {
  const segments = pattern.split("/");
  const firstDynamic = segments.findIndex((segment) => {
    return DYNAMIC_SEGMENT.test(segment);
  });
  const literal =
    firstDynamic === -1 ? segments : segments.slice(0, firstDynamic);
  return posix.join(folder, ...literal).replace(/^\.$/, "");
};

/**
 * Compiles the schema paths of the git source.
 *
 * @param schemaPaths - The schema locations and exclusions
 * @returns The {@link SchemaMatcher}
 */
export const createSchemaMatcher = (
  schemaPaths: SchemaPath[],
  literalFiles: ReadonlySet<SchemaPath> = new Set(),
): SchemaMatcher => {
  const locations = schemaPaths.filter((path) => {
    return !path.excluded;
  });
  const exclusions = schemaPaths.filter((path) => {
    return path.excluded;
  });
  const bases = locations.map(staticBase);
  // As the loader does, look at how each location is written.
  const globbed = schemaPaths.some(({ excluded, negated }) => {
    return excluded || negated === true;
  });
  return {
    matchesFile: (file: string): boolean => {
      return (
        locations.some((location) => {
          return literalFiles.has(location)
            ? file === posix.join(location.folder, location.pattern)
            : selects(location, file, globbed);
        }) &&
        !exclusions.some((exclusion) => {
          return excludes(exclusion, file);
        })
      );
    },
    atRevision: async (hasFile): Promise<SchemaMatcher> => {
      const found = new Set<SchemaPath>();
      for (const location of globbed ? [] : locations) {
        const { folder, pattern } = location;
        // The loader always globs a "*", and a plain name matches only itself.
        if (
          DYNAMIC_SEGMENT.test(pattern) &&
          !pattern.includes("*") &&
          (await hasFile(posix.join(folder, pattern)))
        ) {
          found.add(location);
        }
      }
      return createSchemaMatcher(schemaPaths, found);
    },
    mayReach: (folder: string): boolean => {
      const reaching = locations.filter((location) => {
        return reaches(location, folder);
      });
      return (
        reaching.length > 0 &&
        !exclusions.some((exclusion) => {
          return (
            excludes(exclusion, folder) ||
            excludesBelow(exclusion, folder, reaching)
          );
        })
      );
    },
    mayContain: (folder: string): boolean => {
      return bases.some((base) => {
        return (
          base === folder || isUnder(base, folder) || isUnder(folder, base)
        );
      });
    },
  };
};
