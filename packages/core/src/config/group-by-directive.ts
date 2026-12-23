/**
 * The `groupByDirective` option.
 *
 * @packageDocumentation
 */

import type {
  CliOptions,
  ConfigOptions,
  GroupByDirectiveOptions,
  Maybe,
  Options,
} from "@graphql-markdown/types";
import { PATTERNS, CONFIG_CONSTANTS } from "../const/patterns.ts";

/**
 * Parses and validates the groupByDirective option string format.
 * The format should be \@directive(field|=fallback) where:
 * - directive: Name of the directive to group by
 * - field: Name of the field in the directive to use for grouping
 * - fallback: (Optional) Fallback group name for items without the directive
 *
 * @param groupOptions - The group directive option as a string
 * @returns A parsed `GroupByDirectiveOptions` object or `undefined` if invalid
 * @throws Error if the groupByDirective format is invalid
 * @example
 * ```typescript
 * // Basic usage with directive and field
 * const groupBy1 = parseGroupByOption("@tag(name)");
 * console.log(groupBy1);
 * // { directive: "tag", field: "name", fallback: "Miscellaneous" }
 *
 * // With custom fallback group
 * const groupBy2 = parseGroupByOption("@category(name|=Other)");
 * console.log(groupBy2);
 * // { directive: "category", field: "name", fallback: "Other" }
 *
 * // Invalid format - will throw an error
 * parseGroupByOption("invalid-format");
 * // Error: Invalid "invalid-format"
 * ```
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const parseGroupByOption = (
  groupOptions: unknown,
): Maybe<GroupByDirectiveOptions> => {
  if (typeof groupOptions !== "string") {
    return undefined;
  }

  const parsedOptions = PATTERNS.GROUP_BY_DIRECTIVE.exec(groupOptions);

  if (parsedOptions === null) {
    throw new Error(`Invalid "${groupOptions}"`);
  }

  return {
    directive: parsedOptions[1],
    field: parsedOptions[2],
    fallback: parsedOptions[3] || CONFIG_CONSTANTS.DEFAULT_GROUP,
  } as GroupByDirectiveOptions;
};

/**
 * Resolves `groupByDirective`: CLI over config (string or parsed object).
 *
 * @internal
 */
export const resolveGroupByDirective = (
  cliOpts: CliOptions,
  config: ConfigOptions,
): Options["groupByDirective"] => {
  return (
    parseGroupByOption(cliOpts.groupByDirective) ??
    (typeof config.groupByDirective === "string"
      ? parseGroupByOption(config.groupByDirective)
      : config.groupByDirective)
  );
};
