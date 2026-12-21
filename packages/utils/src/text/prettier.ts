/**
 * Internal library for prettifying files using `prettier`.
 *
 * @packageDocumentation
 */

import type { LoggerType } from "@graphql-markdown/types";

import { runtimeModuleSpecifier } from "../module/module.ts";
import { OPTIONAL_DEPENDENCY_RANGES } from "../module/optional-dependencies.ts";

// Kept out of static analysis so JSR does not turn the optional peer into a hard dependency.
const PRETTIER_MODULE: string = "prettier";

interface PrettierModule {
  resolveConfigFile: () => Promise<string | null | undefined>;
  resolveConfig: (file: string) => Promise<Record<string, unknown> | null>;
  format: (source: string, options: Record<string, unknown>) => Promise<string>;
}

let prettierSetup:
  | Promise<{
      format: PrettierModule["format"];
      options: Record<string, unknown>;
    }>
  | undefined;

/**
 * Load prettier and its configuration once, memoized across calls.
 *
 * @remarks
 * On failure the memoized promise is discarded so a later call can retry.
 *
 * @returns the `format` function and the resolved configuration options.
 */
const loadPrettier = async (): Promise<{
  format: PrettierModule["format"];
  options: Record<string, unknown>;
}> => {
  if (!prettierSetup) {
    prettierSetup = (async (): Promise<{
      format: PrettierModule["format"];
      options: Record<string, unknown>;
    }> => {
      // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
      // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
      const specifier = runtimeModuleSpecifier(
        PRETTIER_MODULE,
        OPTIONAL_DEPENDENCY_RANGES[PRETTIER_MODULE],
      );
      const { resolveConfigFile, resolveConfig, format } = (await import(
        specifier
      )) as PrettierModule;
      const file = await resolveConfigFile();

      let options: Record<string, unknown> = {};
      if (file) {
        options = (await resolveConfig(file)) ?? {};
      }

      return { format, options };
    })();
    prettierSetup.catch(() => {
      prettierSetup = undefined;
    });
  }
  return prettierSetup;
};

/**
 * Reset the memoized Prettier setup. For tests only.
 *
 * @internal
 */
export const resetPrettierCache = (): void => {
  prettierSetup = undefined;
};

const logPrettierMessage = (message: string): void => {
  const globalRecord = globalThis as Record<string, unknown>;
  if ("logger" in globalThis && globalRecord.logger) {
    (globalRecord.logger as LoggerType)._log(message);
  } else {
    globalThis.console.log(message);
  }
};

/**
 * Prettify a string using @see [prettier.format](https://prettier.io/docs/en/api#prettierformatsource-options)
 *
 * @remarks
 * This function logs a warning message on error.
 *
 * @internal
 *
 * @see [Prettier doc for the list of parsers](https://prettier.io/docs/en/options#parser)
 *
 * @param content - the string to be prettified.
 * @param parser - the `prettier` parser to use.
 *
 * @returns a prettified string, or `undefined` if an error occurred.
 *
 */
export const prettify = async (
  content: string,
  parser: string,
): Promise<string | undefined> => {
  let setup: Awaited<ReturnType<typeof loadPrettier>>;
  try {
    setup = await loadPrettier();
  } catch {
    logPrettierMessage(
      `Prettier is not found or not configured. Please install it or disable the "pretty" option.`,
    );
    return undefined;
  }

  try {
    return await setup.format(content, { ...setup.options, parser });
  } catch (error) {
    logPrettierMessage(
      `Prettier could not format the content: ${error instanceof Error ? error.message : String(error)}`,
    );
    return undefined;
  }
};

/**
 * Prettify a Markdown string using {@link prettify} and `markdown` parser.
 *
 * @remarks
 * Same as `prettify(content, "mdx")`.
 *
 * @see {@link prettify}
 *
 * @internal
 *
 * @param content - the string to be prettified.
 *
 * @returns a prettified string, or `undefined` if an error occurred.
 *
 */
export const prettifyMarkdown = async (
  content: string,
): Promise<string | undefined> => {
  return prettify(content, "mdx");
};
