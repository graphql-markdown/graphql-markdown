/**
 * The `printTypeOptions` option.
 *
 * @packageDocumentation
 */

import type {
  CliOptions,
  ConfigPrintTypeOptions,
  Maybe,
  TypeDeprecatedOption,
  TypeHierarchyObjectType,
  TypeHierarchyType,
  TypeHierarchyValueType,
} from "@graphql-markdown/types";
import {
  TypeHierarchy,
  DeprecatedOption,
  DEFAULT_HIERARCHY,
  DEFAULT_OPTIONS,
} from "./defaults.ts";
import { resolveNegatableOption } from "./precedence.ts";

/**
 * Formats the values of an enum for use in error messages, e.g. `a, b or c`.
 *
 * @param values - The allowed enum values
 * @returns The values joined with commas, and the last one joined with `or`
 * @internal
 */
const formatEnumValues = (values: readonly string[]): string => {
  const last = values.at(-1);
  return `${values.slice(0, -1).join(", ")} or ${last}`;
};

/**
 * Resolves the type hierarchy configuration by merging CLI and config file options.
 * Validates that CLI and config don't specify conflicting hierarchy types.
 *
 * @param cliOption - The hierarchy option specified via CLI (string value)
 * @param configOption - The hierarchy option from the config file (string or object)
 * @returns The resolved type hierarchy object
 * @throws Error if CLI and config specify conflicting hierarchy types
 * @example
 * ```typescript
 * // Using hierarchy from CLI (string format)
 * const hierarchy1 = getTypeHierarchyOption("api", undefined);
 * console.log(hierarchy1); // { api: {} }
 *
 * // Using hierarchy from config (object format)
 * const hierarchy2 = getTypeHierarchyOption(undefined, { entity: { User: ["posts"] } });
 * console.log(hierarchy2); // { entity: { User: ["posts"] } }
 *
 * // Error case - conflicting hierarchies
 * getTypeHierarchyOption("api", { entity: {} });
 * // Error: Hierarchy option mismatch in CLI flag 'api' and config 'entity'
 *
 * // Error case - unknown hierarchy value
 * getTypeHierarchyOption("foo");
 * // Error: Invalid "hierarchy" value "foo": expected api, entity or flat.
 * ```
 * @throws Error if a non-empty string value is not a known hierarchy type (case-insensitive), or if CLI and config specify conflicting hierarchy types
 * @see {@link TypeHierarchy} for available hierarchy types
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getTypeHierarchyOption = (
  cliOption?: Maybe<TypeHierarchyValueType>,
  configOption?: Maybe<TypeHierarchyType>,
): Maybe<TypeHierarchyObjectType> => {
  const parseValue = (
    config?: Maybe<TypeHierarchyType>,
  ): Maybe<TypeHierarchyObjectType> => {
    if (typeof config === "string") {
      if (config.length === 0) {
        return undefined;
      }
      const allowed = Object.values(TypeHierarchy);
      const normalized = config.toLocaleLowerCase();
      const match = allowed.find((value: string): boolean => {
        return value === normalized;
      });
      if (!match) {
        throw new Error(
          `Invalid "hierarchy" value "${config}": expected ${formatEnumValues(allowed)}.`,
        );
      }
      return { [match]: {} };
    }
    return config;
  };

  const toStringHierarchy = (
    hierarchy: Maybe<TypeHierarchyObjectType>,
  ): Maybe<TypeHierarchyValueType> => {
    return hierarchy && (Object.keys(hierarchy)[0] as TypeHierarchyValueType);
  };

  const cliHierarchy = parseValue(cliOption);
  const configHierarchy = parseValue(configOption);

  if (cliHierarchy && configHierarchy) {
    const strCliHierarchy = toStringHierarchy(cliHierarchy);
    const strConfigHierarchy = toStringHierarchy(configHierarchy);
    if (strCliHierarchy !== strConfigHierarchy) {
      throw new Error(
        `Hierarchy option mismatch in CLI flag '${strCliHierarchy}' and config '${strConfigHierarchy}'`,
      );
    }
  }

  return cliHierarchy ?? configHierarchy ?? DEFAULT_HIERARCHY;
};

/**
 * Resolves the deprecated handling option from CLI or config values (case-insensitive).
 *
 * @param cliOpts - The CLI options
 * @param configOptions - The print type options from the config file
 * @returns The resolved deprecated option, or the default when none is set or the value is empty
 * @throws Error if the value is not a known deprecated option (`default`, `group` or `skip`)
 */
const resolveDeprecatedOption = (
  cliOpts: Maybe<CliOptions>,
  configOptions: Maybe<ConfigPrintTypeOptions>,
): TypeDeprecatedOption => {
  const original = (cliOpts?.deprecated ??
    configOptions?.deprecated ??
    DEFAULT_OPTIONS.printTypeOptions.deprecated) as string;
  if (original === "") {
    return DEFAULT_OPTIONS.printTypeOptions.deprecated;
  }
  const allowed = Object.values(DeprecatedOption);
  const normalized = original.toLocaleLowerCase();
  if (!allowed.includes(normalized as DeprecatedOption)) {
    throw new Error(
      `Invalid "deprecated" value "${original}": expected ${formatEnumValues(allowed)}.`,
    );
  }
  return normalized as TypeDeprecatedOption;
};

/**
 * Builds the print type options by merging CLI options, config file options, and defaults.
 * Handles various formatting options for type documentation.
 *
 * @param cliOpts - CLI options for print type configuration
 * @param configOptions - Config file options for print type configuration
 * @returns The resolved print type options with all required fields
 * @example
 * ```typescript
 * const cliOptions = { deprecated: "group" };
 * const configOptions = {
 *   exampleSection: { directive: "example" },
 *   hierarchy: "entity"
 * };
 *
 * const printOptions = getPrintTypeOptions(cliOptions, configOptions);
 * console.log(printOptions);
 * // {
 * //   deprecated: "group", // From CLI
 * //   exampleSection: { directive: "example" }, // From config
 * //   parentTypePrefix: true, // Default value
 * //   typeBadges: true, // Default value
 * //   hierarchy: { entity: {} } // Parsed from config
 * // }
 * ```
 * @see {@link DeprecatedOption} for deprecated handling options
 * @see {@link getTypeHierarchyOption} for hierarchy resolution
 */
export const getPrintTypeOptions = (
  cliOpts: Maybe<CliOptions>,
  configOptions: Maybe<ConfigPrintTypeOptions>,
): Required<ConfigPrintTypeOptions> => {
  return {
    deprecated: resolveDeprecatedOption(cliOpts, configOptions),
    exampleSection:
      configOptions?.exampleSection ??
      DEFAULT_OPTIONS.printTypeOptions.exampleSection,
    parentTypePrefix: resolveNegatableOption(
      cliOpts?.noParentType,
      configOptions?.parentTypePrefix,
      DEFAULT_OPTIONS.printTypeOptions.parentTypePrefix,
    ),
    typeBadges: resolveNegatableOption(
      cliOpts?.noTypeBadges,
      configOptions?.typeBadges,
      DEFAULT_OPTIONS.printTypeOptions.typeBadges,
    ),
    hierarchy: getTypeHierarchyOption(
      cliOpts?.hierarchy,
      configOptions?.hierarchy,
    ),
  } as Required<ConfigPrintTypeOptions>;
};
