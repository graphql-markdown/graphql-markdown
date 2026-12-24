/**
 * The `docOptions` option.
 *
 * @packageDocumentation
 */

import type {
  CliOptions,
  ConfigDocOptions,
  Maybe,
} from "@graphql-markdown/types";
import { DEFAULT_OPTIONS } from "./defaults.ts";
import { resolveNegatableOption } from "./precedence.ts";

/**
 * Builds the document options by merging CLI options, config file options, and defaults.
 * Handles index generation flag and front matter configuration.
 *
 * @param cliOpts - CLI options for document generation
 * @param configOptions - Config file options for document generation
 * @returns The resolved document options with all required fields
 * @example
 * ```typescript
 * const cliOptions = { index: true };
 * const configOptions = { frontMatter: { sidebar_label: 'API' } };
 *
 * const docOptions = getDocOptions(cliOptions, configOptions);
 * console.log(docOptions);
 * // {
 * //   index: true,
 * //   frontMatter: { sidebar_label: 'API' }
 * // }
 * ```
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getDocOptions = (
  cliOpts?: Maybe<CliOptions>,
  configOptions?: Maybe<ConfigDocOptions>,
): Required<ConfigDocOptions> => {
  const cliIndex =
    typeof cliOpts?.index === "boolean" ? cliOpts.index : undefined;
  const configIndex =
    typeof configOptions?.index === "boolean" ? configOptions.index : undefined;
  const index = cliIndex ?? configIndex ?? DEFAULT_OPTIONS.docOptions!.index;
  const sectionHeaderId = resolveNegatableOption(
    cliOpts?.noSectionId,
    configOptions?.sectionHeaderId,
    DEFAULT_OPTIONS.docOptions!.sectionHeaderId!,
  );
  return {
    categorySort: configOptions?.categorySort,
    // `false` disables the front matter, it must not be spread into an object
    frontMatter:
      configOptions?.frontMatter === false
        ? false
        : { ...configOptions?.frontMatter },
    // the framework name and version are set by the framework plugin, and are
    // needed by the formatters to adjust their output to the target version
    generatorFrameworkName: configOptions?.generatorFrameworkName,
    generatorFrameworkVersion: configOptions?.generatorFrameworkVersion,
    index,
    sectionHeaderId,
  } as Required<ConfigDocOptions>;
};
