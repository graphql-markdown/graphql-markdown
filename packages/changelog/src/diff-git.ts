/**
 * Loader for the optional `@graphql-markdown/diff-git` package, which builds
 * the history of the `"git"` source. It is only loaded for that source, so the
 * snapshot source does not need the git dependencies.
 *
 * @module
 */

import type { DiffGitModule } from "@graphql-markdown/types";
import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import { OPTIONAL_DEPENDENCY_RANGES } from "./optional-dependencies.ts";

// Kept out of static analysis so JSR does not turn the optional peer into a hard dependency.
const DIFF_GIT_MODULE: string = "@graphql-markdown/diff-git";

/** Error codes of a module that cannot be resolved (ESM and CommonJS). */
const NOT_FOUND_CODES: ReadonlySet<unknown> = new Set([
  "ERR_MODULE_NOT_FOUND",
  "MODULE_NOT_FOUND",
]);

/** The package or module a resolution error reports as missing. */
const MISSING_MODULE_NAME: RegExp = /Cannot find (?:package|module) '([^']+)'/;

/**
 * How Yarn PnP reports that the package itself is not available. It is followed
 * by " (a peer dependency)" or by a comma, so the name of another package
 * starting the same way does not match.
 */
const PNP_MISSING_MODULE: RegExp =
  /tried to access @graphql-markdown\/diff-git[ ,]/;

/**
 * Describes why the diff-git package could not be imported. Only the package
 * itself being absent asks to install it: a missing dependency of it has the
 * same error code, and a message holding its path.
 *
 * @param error - The import error
 * @returns The error to throw
 */
const toLoadError = (error: unknown): Error => {
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: unknown } | null | undefined)?.code;
  if (
    NOT_FOUND_CODES.has(code) &&
    (MISSING_MODULE_NAME.exec(message)?.[1] === DIFF_GIT_MODULE ||
      PNP_MISSING_MODULE.test(message))
  ) {
    return new Error(
      `The "git" changelog source needs the "${DIFF_GIT_MODULE}" package. Install it (npm install ${DIFF_GIT_MODULE}), or set "source" to "snapshot"`,
      { cause: error },
    );
  }
  // Node.js appends a "Require stack" of paths; the full error is the cause.
  const reason = message.split("\n", 1)[0].replace(/\.$/, "");
  return new Error(
    `The "${DIFF_GIT_MODULE}" package could not be loaded: ${reason}`,
    { cause: error },
  );
};

/**
 * Loads the optional `@graphql-markdown/diff-git` package.
 *
 * @returns A promise resolving to the module
 * @throws Error when the package is not installed or cannot be loaded
 * @throws TypeError when the package does not match the version of this package
 */
export const loadDiffGitModule = async (): Promise<DiffGitModule> => {
  // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
  // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(
    DIFF_GIT_MODULE,
    OPTIONAL_DEPENDENCY_RANGES[DIFF_GIT_MODULE],
  );
  let diffGit: Partial<DiffGitModule>;
  try {
    diffGit = (await import(specifier)) as Partial<DiffGitModule>;
  } catch (error: unknown) {
    throw toLoadError(error);
  }
  if (typeof diffGit.getGitHistory !== "function") {
    throw new TypeError(
      `The "${DIFF_GIT_MODULE}" and "@graphql-markdown/changelog" versions do not match. Update both packages`,
    );
  }
  return diffGit as DiffGitModule;
};
