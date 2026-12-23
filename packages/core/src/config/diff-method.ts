/**
 * The `diffMethod` option.
 *
 * @packageDocumentation
 */

import type {
  CliOptions,
  ConfigOptions,
  DiffMethodConfig,
  Maybe,
  TypeDiffMethod,
} from "@graphql-markdown/types";
import { log, LogLevel } from "@graphql-markdown/logger";
import { suggestSetting } from "@graphql-markdown/utils";
import { resolveObjectDiffMethod } from "./validation.ts";
import { DiffMethod } from "./defaults.ts";
import { isUntrustedDiffMethod } from "./trust.ts";

/**
 * Returns FORCE as the diff method.
 * This function is used when documentation should be forcefully regenerated.
 *
 * @returns The FORCE diff method
 * @example
 * ```typescript
 * const method = getForcedDiffMethod();
 * console.log(method); // "FORCE"
 * ```
 * @see {@link DiffMethod} for available diff methods
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getForcedDiffMethod = (): TypeDiffMethod => {
  return DiffMethod.FORCE;
};

const getNormalizedDiffMethod = (diff: TypeDiffMethod): TypeDiffMethod => {
  return diff.toUpperCase() as TypeDiffMethod;
};

/**
 * Legacy method names for which {@link buildConfig} already logged the
 * deprecation warning in this process. Watch mode rebuilds the configuration
 * on every run; without this dedup the warning would repeat on every rerun.
 * Direct calls to {@link getDiffMethod} always log.
 * @internal
 */
const legacyDiffWarningLogged = new Set<string>();

/**
 * Link to the upgrade guide describing the removal of the implicit
 * `@graphql-markdown/diff` module.
 * @internal
 */
const DIFF_UPGRADE_GUIDE_URL =
  "https://graphql-markdown.dev/docs/guides/upgrade-1-47";

/**
 * Logs the deprecation warning of the legacy `SCHEMA-DIFF` / `SCHEMA-HASH`
 * string forms, which no longer load any diff module.
 *
 * @internal
 */
const warnLegacyDiffMethod = (method: string): void => {
  log(
    `The string diffMethod "${method}" is deprecated and no longer loads any diff module: no schema comparison is done and the documentation is always generated. Set \`diffMethod\` to { module: "@graphql-markdown/diff", method: "${method}" } (and install that package) to compare schemas. See ${DIFF_UPGRADE_GUIDE_URL}`,
    LogLevel.warn,
  );
};

/**
 * String `diffMethod` values accepted by core (case-insensitive).
 * @internal
 */
const SUPPORTED_DIFF_METHOD_STRINGS: ReadonlySet<string> = new Set([
  "NONE",
  "FORCE",
  "SCHEMA-DIFF",
  "SCHEMA-HASH",
]);

/**
 * Throws when a string `diffMethod` is not one of the supported values.
 *
 * @throws TypeError listing the accepted values, with a suggestion for likely typos.
 * @internal
 */
const assertSupportedDiffMethodString = (method: string): void => {
  if (SUPPORTED_DIFF_METHOD_STRINGS.has(method)) {
    return;
  }
  const suggestion = suggestSetting(method, SUPPORTED_DIFF_METHOD_STRINGS);
  const hint =
    suggestion === undefined ? "" : ` (did you mean "${suggestion}"?)`;
  throw new TypeError(
    `Unsupported diffMethod "${method}"${hint}. Accepted strings are ${[...SUPPORTED_DIFF_METHOD_STRINGS].join(", ")}; use the object form { module, method } for a custom diff module.`,
  );
};

/**
 * Resolves a string `diffMethod` to a core setting. The legacy
 * `SCHEMA-DIFF` / `SCHEMA-HASH` names do no comparison and resolve to `NONE`.
 *
 * @internal
 */
const resolveStringDiffMethod = (
  diff: TypeDiffMethod,
  warn: boolean,
): TypeDiffMethod => {
  const method = getNormalizedDiffMethod(diff);
  assertSupportedDiffMethodString(method);
  if (method === "SCHEMA-DIFF" || method === "SCHEMA-HASH") {
    if (warn) {
      warnLegacyDiffMethod(method);
    }
    return "NONE";
  }
  return method;
};

/**
 * Resolves the configured diff method, accepting both the legacy string form
 * and the pluggable {@link DiffMethodConfig} object form.
 *
 * - String form: `NONE` and `FORCE` are returned as-is (normalized to upper
 *   case). The deprecated `SCHEMA-DIFF` and `SCHEMA-HASH` names no longer
 *   load any diff module: they resolve to `NONE` (no comparison, generation
 *   always runs) and log a deprecation warning with a migration hint.
 * - Object form: `{ module, method }` are validated and `options` are passed
 *   through untouched. `NONE` and `FORCE` are rejected: they are core
 *   settings, not diff module methods. The `module` specifier must be a bare
 *   package name or a path relative to the current working directory
 *   (`./` or `../`): URL schemes (`data:`, `http:`, `file:`, `node:`, …) and
 *   absolute paths are rejected, so a configuration file cannot make
 *   `import()` execute inline or remote code.
 *
 * @param diff - The diff method as a string or a {@link DiffMethodConfig}.
 * @param trusted - Whether the value comes from a trusted source (CLI flag,
 *   JS config file, entry-point defaults). Trusted sources allow absolute
 *   paths (only URL schemes are rejected); untrusted data config files
 *   (`.graphqlrc.yml`) reject absolute paths too. Defaults to `false` (strict).
 * @param option - The configuration option name used in error messages.
 *   Defaults to `"diffMethod"`; the changelog feature passes
 *   `"changelog.diff"` so validation errors name the right setting.
 * @returns The normalized string (`NONE`/`FORCE`) or the validated object form.
 * @throws TypeError if the string form is not a supported value, or the object form misses `module` or `method`.
 * @throws Error if the object form uses `NONE` or `FORCE`, or a `module`
 *   specifier with a URL scheme or an absolute path (untrusted sources only).
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getDiffMethod = (
  diff: DiffMethodConfig | TypeDiffMethod,
  trusted: boolean = false,
  option: string = "diffMethod",
): DiffMethodConfig | TypeDiffMethod => {
  if (typeof diff === "string") {
    return resolveStringDiffMethod(diff, true);
  }

  return resolveObjectDiffMethod(diff, trusted, option);
};

/**
 * Resolves the diff method like {@link getDiffMethod}, but logs the legacy
 * string form's deprecation warning only once per process and per method.
 * Watch mode calls {@link buildConfig} on every run, and the warning must
 * not repeat on each rerun; direct {@link getDiffMethod} calls (unit tests,
 * programmatic use) keep logging on every call.
 *
 * @internal
 */
const getDiffMethodWithDedupedWarning = (
  diff: DiffMethodConfig | TypeDiffMethod,
  trusted: boolean = false,
): DiffMethodConfig | TypeDiffMethod => {
  if (typeof diff !== "string") {
    return getDiffMethod(diff, trusted);
  }
  const method = getNormalizedDiffMethod(diff);
  const alreadyLogged = legacyDiffWarningLogged.has(method);
  legacyDiffWarningLogged.add(method);
  return resolveStringDiffMethod(diff, !alreadyLogged);
};

/**
 * Resolves the diff method option: forced, or CLI over config.
 *
 * @internal
 */
export const resolveDiffMethodOption = (
  force: boolean,
  cliOpts: CliOptions,
  config: ConfigOptions,
  configFileOpts: Maybe<ConfigOptions>,
  graphqlConfigOpts: Maybe<ConfigOptions>,
): DiffMethodConfig | TypeDiffMethod => {
  if (force) {
    return getForcedDiffMethod();
  }
  return getDiffMethodWithDedupedWarning(
    cliOpts.diff ?? config.diffMethod!,
    // M5: trusted unless the effective module comes from the GraphQL Config
    // data file (.graphqlrc.yml).
    !isUntrustedDiffMethod(cliOpts, config, configFileOpts, graphqlConfigOpts),
  );
};
