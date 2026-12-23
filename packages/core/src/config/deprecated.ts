/**
 * Exports of published versions that core no longer uses.
 *
 * @packageDocumentation
 */

import type {
  CliOptions,
  ConfigDocOptions,
  ConfigPrintTypeOptions,
  Maybe,
} from "@graphql-markdown/types";

/**
 * Does nothing.
 *
 * @deprecated No replacement needed: it always returns `{}`.
 */
export const parseDeprecatedDocOptions = (
  _cliOpts?: Maybe<CliOptions>,
  _configOptions?: Maybe<ConfigDocOptions>,
): Record<string, never> => {
  return {};
};

/**
 * Does nothing.
 *
 * @deprecated No replacement needed: it always returns `{}`.
 */
export const parseDeprecatedPrintTypeOptions = (
  _cliOpts?: Maybe<CliOptions>,
  _configOptions?: Maybe<ConfigPrintTypeOptions>,
): Record<string, never> => {
  return {};
};
