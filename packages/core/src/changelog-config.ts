/**
 * Validation of the `changelog` configuration option.
 *
 * The option itself (keys, `source`, `labels`, `since`, `file`) is parsed by
 * the optional `@graphql-markdown/changelog` package. Core only supplies what
 * the package cannot know: how a `changelog.diff` module is validated, which
 * depends on core's diff method and trust rules.
 *
 * @packageDocumentation
 */
import type {
  ChangelogConfig,
  DiffMethodConfig,
  Maybe,
} from "@graphql-markdown/types";

import { describeInvalidValue } from "@graphql-markdown/utils";

import { loadChangelogModule } from "./changelog-module.ts";
import { resolveObjectDiffMethod } from "./config-validation.ts";

/**
 * Validates `changelog.diff`: a `{ module, method, options? }` object, with the
 * same module-specifier rules as `diffMethod`.
 *
 * @param rawDiff - The raw `changelog.diff` value
 * @param trusted - Whether the configuration comes from a trusted source
 * @returns The validated diff method config, or `undefined` when absent
 * @throws TypeError when the value is not an object
 */
export const parseChangelogDiff = (
  rawDiff: unknown,
  trusted: boolean,
): DiffMethodConfig | undefined => {
  if (rawDiff === undefined) {
    return undefined;
  }
  if (
    typeof rawDiff !== "object" ||
    rawDiff === null ||
    Array.isArray(rawDiff)
  ) {
    throw new TypeError(
      `Option 'changelog.diff' must be a { module, method } object, got ${describeInvalidValue(rawDiff)}.`,
    );
  }
  return resolveObjectDiffMethod(
    rawDiff as DiffMethodConfig,
    trusted,
    "changelog.diff",
  );
};

/**
 * Resolves the `changelog` option by asking the changelog package to validate
 * and normalize it.
 *
 * When the package is not installed the option is ignored as far as
 * validation goes: it is passed through untouched, and the page generation
 * logs the "install the package" warning and skips the changelog.
 *
 * @param changelog - The raw `changelog` option
 * @param trusted - Whether the configuration comes from a trusted source
 * @returns The normalized option, or `undefined` when none is set
 * @throws Error/TypeError when the installed package rejects the option
 */
export const getChangelogOption = async (
  changelog: Maybe<ChangelogConfig>,
  trusted: boolean = false,
): Promise<Maybe<ChangelogConfig>> => {
  if (changelog === null || changelog === undefined) {
    return undefined;
  }
  const changelogModule = await loadChangelogModule(true);
  if (changelogModule === undefined) {
    return changelog;
  }
  return changelogModule.parseChangelogConfig(changelog, (rawDiff) => {
    return parseChangelogDiff(rawDiff, trusted);
  });
};
