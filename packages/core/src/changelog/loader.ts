/**
 * Loader for the optional `@graphql-markdown/changelog` package, shared by the
 * config build (which asks it to validate the `changelog` option) and by the
 * changelog page generation.
 *
 * @packageDocumentation
 */
import type { ChangelogModule } from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

/** Package name of the optional changelog package. */
const CHANGELOG_MODULE = "@graphql-markdown/changelog";

/**
 * Asynchronously loads the optional `@graphql-markdown/changelog` module.
 *
 * @param quiet - Skip the "not installed" warning (the config build probes for
 *   the package; the warning is logged once, when the page is generated)
 * @returns A promise that resolves to the imported module, or undefined when
 *   the package is not installed (logs a warning unless `quiet`).
 *
 * @internal
 */
export const loadChangelogModule = async (
  quiet: boolean = false,
): Promise<ChangelogModule | undefined> => {
  // Specifier is a constant, but resolved into a variable first: tsgo's CJS
  // emit of `import(fn(x))` with rewriteRelativeImportExtensions leaves `fn`
  // unqualified (ReferenceError).
  const specifier = runtimeModuleSpecifier(CHANGELOG_MODULE);
  return import(specifier).catch((error: unknown) => {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (!quiet) {
      log(
        `An error occurred while loading the changelog package "${CHANGELOG_MODULE}": ${errorMessage}. Install it to enable the changelog feature.`,
        LogLevel.warn,
      );
    }
    return undefined;
  }) as Promise<ChangelogModule | undefined>;
};
