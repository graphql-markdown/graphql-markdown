/**
 * Classification of the inputs a watch session depends on.
 *
 * @module watch/inputs
 */
import { existsSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface WatchedFile {
  path: string;
}

export interface WatchedGlob {
  /** Static directory the pattern starts from. */
  base: string;
  /** Full pattern, as written. */
  pattern: string;
  /** File extension the pattern ends with (with dot), when it has one. */
  extension?: string;
  /** Whether the pattern reaches below its base directory (`**` or a `/`). */
  recursive: boolean;
}

export type PolledKind = "git" | "github" | "other" | "url";

export interface PolledPointer {
  kind: PolledKind;
  pointer: string;
}

export interface WatchInputs {
  files: WatchedFile[];
  globs: WatchedGlob[];
  polled: PolledPointer[];
  /** Paths whose change requires a process restart. */
  restart: string[];
  /** Directory names or absolute paths never watched. */
  exclude: string[];
}

/** Subset of the built configuration the watcher cares about. */
export interface WatchConfigInput {
  schemaLocation?: unknown;
  homepageLocation?: unknown;
  formatter?: unknown;
  loaders?: unknown;
  /**
   * The resolved diff method: a local `diffMethod.module` (object form) is
   * restart-watched like the formatter and loader modules (L4).
   */
  diffMethod?: unknown;
  outputDir?: string;
  tmpDir?: string;
}

export interface WatchInputsOptions {
  configFilepath?: string;
  extraRestartPaths?: string[];
}

const CODE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
]);
const DATA_CONFIG_EXTENSIONS = new Set([".yaml", ".yml", ".json", ".toml", ""]);
const GLOB_CHARS = /[*?[\]{}!]/;
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
// remote schemes with their own kind; any other one is "other"
const REMOTE_KINDS = new Map<string, PolledKind>([
  ["http", "url"],
  ["https", "url"],
  ["github", "github"],
  ["git", "git"],
]);

const toAbsolute = (value: string): string => {
  return value.startsWith("file:") ? fileURLToPath(value) : resolve(value);
};

const classifyRemote = (pointer: string): PolledKind | undefined => {
  const scheme = SCHEME.exec(pointer)?.[1]?.toLowerCase();
  // a single letter is a Windows drive
  if (!scheme || scheme.length === 1 || scheme === "file") {
    return undefined;
  }
  return REMOTE_KINDS.get(scheme) ?? "other";
};

const toGlob = (pointer: string): WatchedGlob => {
  const segments = pointer.split(/[\\/]/);
  const index = segments.findIndex((segment) => {
    return GLOB_CHARS.test(segment);
  });
  const staticPart = segments.slice(0, index).join("/");
  const base = resolve(
    staticPart === "" && pointer.startsWith("/") ? "/" : staticPart || ".",
  );
  const extension = /\.[a-z0-9]+$/i.exec(pointer)?.[0];
  const rest = segments.slice(index);
  const recursive =
    rest.length > 1 ||
    rest.some((segment) => {
      return segment.includes("**");
    });
  return {
    base,
    pattern: pointer,
    ...(extension ? { extension } : {}),
    recursive,
  };
};

const pointerKeys = (location: unknown): string[] => {
  if (typeof location === "string") return [location];
  if (Array.isArray(location)) return location.flatMap(pointerKeys);
  if (location && typeof location === "object") return Object.keys(location);
  return [];
};

const classifyLocal = (path: string, into: WatchInputs): void => {
  if (CODE_EXTENSIONS.has(extname(path).toLowerCase())) {
    into.restart.push(path);
  } else if (existsSync(path) && statSync(path).isFile()) {
    into.files.push({ path });
  }
};

const classifyPointer = (pointer: string, into: WatchInputs): void => {
  const kind = classifyRemote(pointer);
  if (kind) {
    into.polled.push({ kind, pointer });
  } else if (GLOB_CHARS.test(pointer)) {
    into.globs.push(toGlob(pointer));
  } else {
    classifyLocal(toAbsolute(pointer), into);
  }
};

/**
 * Matches a module specifier that refers to a local file: a path relative to
 * the current working directory (`./` or `../`, with `/` or `\` separators),
 * an absolute path, or a `file:` URL. Other URL schemes (`data:`, `http:`,
 * …) are never local files and are rejected. A single-letter scheme is a
 * Windows drive letter, hence an absolute path.
 */
const RELATIVE_MODULE_PATH = /^\.{1,2}[/\\]/;

const isLocalModule = (value: string): boolean => {
  if (RELATIVE_MODULE_PATH.test(value)) return true;
  const scheme = SCHEME.exec(value)?.[1]?.toLowerCase();
  if (scheme) {
    return scheme === "file" || scheme.length === 1;
  }
  return isAbsolute(value);
};

const moduleValues = (value: unknown): string[] => {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "module" in record
      ? moduleValues(record.module)
      : Object.values(record).flatMap(moduleValues);
  }
  return [];
};

const addConfigFile = (path: string, into: WatchInputs): void => {
  const extension = extname(path).toLowerCase();
  if (DATA_CONFIG_EXTENSIONS.has(extension)) {
    into.files.push({ path: resolve(path) });
  } else if (CODE_EXTENSIONS.has(extension)) {
    into.restart.push(resolve(path));
  }
};

const unique = <T>(items: T[], key: (item: T) => string): T[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const id = key(item);
    return seen.has(id) ? false : (seen.add(id), true);
  });
};

/**
 * Sorts the inputs of a built configuration into watched files, watched globs,
 * polled pointers and restart-class paths.
 *
 * @param config - Built configuration (or a subset of it).
 * @param options - Config file path and additional restart-class paths.
 * @returns The classified inputs and the exclusion list.
 */
export const resolveWatchInputs = (
  config: WatchConfigInput,
  options: WatchInputsOptions = {},
): WatchInputs => {
  const inputs: WatchInputs = {
    files: [],
    globs: [],
    polled: [],
    restart: [],
    exclude: ["node_modules", ".git"],
  };

  for (const pointer of pointerKeys(config.schemaLocation)) {
    classifyPointer(pointer, inputs);
  }

  const homepage = config.homepageLocation;
  if (typeof homepage === "string" && classifyRemote(homepage) === undefined) {
    // Watched even while missing: an editor or a tool may write it back. Not
    // without its folder, which cannot be watched: the file joins the list once
    // the folder exists, and that change makes the watcher bind again.
    const path = toAbsolute(homepage);
    if (existsSync(dirname(path))) inputs.files.push({ path });
  }

  if (options.configFilepath) addConfigFile(options.configFilepath, inputs);

  // Module specifiers that are local files require a restart to apply:
  // editing them must not be served by the already-loaded module. This
  // covers the formatter, the loaders and a custom diffMethod.module (L4).
  for (const value of [
    ...moduleValues(config.formatter),
    ...moduleValues(config.loaders),
    ...moduleValues(config.diffMethod),
  ]) {
    if (isLocalModule(value)) inputs.restart.push(toAbsolute(value));
  }
  inputs.restart.push(...(options.extraRestartPaths ?? []).map(toAbsolute));

  for (const dir of [config.outputDir, config.tmpDir]) {
    if (dir) inputs.exclude.push(resolve(dir));
  }

  return {
    ...inputs,
    files: unique(inputs.files, (file) => {
      return file.path;
    }),
    globs: unique(inputs.globs, (glob) => {
      return glob.pattern;
    }),
    polled: unique(inputs.polled, (item) => {
      return item.pointer;
    }),
    restart: unique(inputs.restart, (path) => {
      return path;
    }),
  };
};
