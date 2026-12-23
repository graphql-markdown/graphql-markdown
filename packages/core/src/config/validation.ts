/**
 * Shared configuration validation helpers.
 *
 * @packageDocumentation
 */

import {
  describeInvalidValue,
  MODULE_SPECIFIER_HINT,
  MODULE_SPECIFIER_SCHEME,
  validateModuleSpecifierScheme,
} from "@graphql-markdown/utils";
import type { DiffMethodConfig, TypeDiffMethod } from "@graphql-markdown/types";

export { validateModuleSpecifierScheme };

/**
 * Strict shape of a bare module specifier: an npm package name, optionally
 * scoped (`@scope/name`), followed by optional subpath segments. Names and
 * scopes start with an alphanumeric or `~`; subpath segments never start with
 * `.`, so `.` and `..` segments cannot appear, and `%` (percent-encoded
 * dots), `\` and empty segments are excluded.
 */
const BARE_MODULE_SPECIFIER =
  /^(?:@[a-z0-9~][a-z0-9._~-]*\/)?[a-z0-9~][a-z0-9._~-]*(?:\/[^./\\%][^/\\%]*)*$/i;

/** Matches a `..` path segment, or a percent-encoded dot, in a relative path. */
const MODULE_SPECIFIER_TRAVERSAL = /(?:^|\/)\.\.(?:\/|$)|%2e/i;

/**
 * Validates a user-configured module specifier at the config parsing
 * boundary, before it can reach `import()`.
 *
 * Only two forms are allowed: a bare package name matching
 * {@link BARE_MODULE_SPECIFIER} (e.g. `@graphql-markdown/diff`), and a path
 * relative to the current working directory starting with `./`. URL schemes
 * (`data:`, `http:`, `https:`, `file:`, `node:`, …), absolute paths and `..`
 * path traversal (also percent-encoded, or hidden behind a package name) are
 * rejected: a GraphQL Config file, in any format (`.graphqlrc.yml`,
 * `graphql.config.js`, etc.), must not be able to make `import()` fetch a
 * remote module, execute inline code, or load a file outside the project and
 * its installed packages. A `./x.js` path or an installed package may still
 * run repo-local code: that is the same trust level as the repository itself,
 * and is not blocked here.
 *
 * Trusted sources (CLI flags, options passed to `buildConfig` such as the
 * Docusaurus plugin options, and entry-point defaults) use the permissive
 * {@link validateModuleSpecifierScheme} instead.
 *
 * @param specifier - The module specifier to validate.
 * @param option - The configuration option the specifier comes from, used in
 *   the error message (e.g. `diffMethod.module`, `formatter`, `loaders`).
 * @throws Error when the specifier uses a URL scheme, an absolute path, `..`
 *   traversal, is not a valid package name, or contains leading/trailing
 *   whitespace or control characters.
 */
export const validateModuleSpecifier = (
  specifier: string,
  option: string,
): void => {
  validateModuleSpecifierScheme(specifier, option);
  // A single-letter scheme is a Windows drive letter; a leading slash is a
  // POSIX or UNC absolute path.
  if (
    MODULE_SPECIFIER_SCHEME.test(specifier) ||
    specifier.startsWith("/") ||
    specifier.startsWith("\\")
  ) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": absolute paths are not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
  const normalized = specifier.replaceAll("\\", "/");
  if (MODULE_SPECIFIER_TRAVERSAL.test(normalized)) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": ".." path traversal is not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
  // Check the raw specifier: `normalized` rewrites backslashes, so a `.\x.mjs`
  // would otherwise pass as `./x.mjs` while the raw value is what gets imported.
  if (
    specifier.includes("\\") ||
    (!normalized.startsWith("./") && !BARE_MODULE_SPECIFIER.test(specifier))
  ) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": expected a package name or a "./" relative path. ${MODULE_SPECIFIER_HINT}`,
    );
  }
};

/**
 * Asserts that `options` of the object form is a plain object when set.
 *
 * @param options - The `options` value of the object form.
 * @param option - The configuration option name used in error messages.
 * @throws TypeError if `options` is not a plain object.
 */
export const assertDiffMethodOptions = (
  options: unknown,
  option: string,
): void => {
  // A configuration file is untrusted runtime JavaScript: `options` can be
  // null at runtime, which {@link DiffMethodConfig} cannot express.
  if (
    options !== undefined &&
    (typeof options !== "object" || options === null || Array.isArray(options))
  ) {
    throw new TypeError(
      `Option '${option}' requires 'options' to be a plain object, got ${describeInvalidValue(options)}.`,
    );
  }
};

/**
 * Rejects the `NONE`/`FORCE` core settings in the object form (M1),
 * case-insensitively. The method itself is passed through as-is:
 * case-sensitive custom diff modules must not be silently uppercased.
 *
 * @param method - The `method` value of the object form.
 * @param option - The configuration option name used in error messages.
 * @throws Error if `method` is `NONE` or `FORCE`.
 */
export const assertNotCoreDiffMethod = (
  method: string,
  option: string,
): void => {
  const normalized = method.toUpperCase();
  if (normalized === "NONE") {
    // The string form hint only applies to `diffMethod`: the changelog's
    // `diff` accepts the object form only.
    throw new Error(
      `Diff method "NONE" cannot be used in the object form of '${option}': ${
        option === "diffMethod"
          ? 'use the string form "NONE" or omit the option.'
          : "omit the option or set a real diff module method."
      }`,
    );
  }
  if (normalized === "FORCE") {
    throw new Error(
      `Diff method "FORCE" cannot be used in the object form of '${option}': use the 'force' option instead.`,
    );
  }
};

/**
 * Validates the object form of a diff method config.
 *
 * @param diff - The diff method value (untrusted: any type at runtime).
 * @param trusted - Whether the value comes from a trusted source; untrusted
 *   sources get the strict module specifier check.
 * @param option - The configuration option name used in error messages.
 * @returns The validated object form.
 * @throws TypeError or Error if the object form is malformed.
 * @internal
 */
export const resolveObjectDiffMethod = (
  diff: DiffMethodConfig | TypeDiffMethod,
  trusted: boolean,
  option: string,
): DiffMethodConfig => {
  // A configuration file is untrusted runtime JavaScript: guard against
  // values the types cannot express (null, arrays, numbers...).
  const candidate: unknown = diff;
  if (typeof candidate !== "object" || candidate === null) {
    throw new TypeError(`Invalid "${option}": ${String(candidate)}`);
  }

  const { module, method, options } = candidate as DiffMethodConfig;
  if (typeof module !== "string" || module.length === 0) {
    throw new TypeError(
      `Option '${option}' requires a non-empty 'module' string.`,
    );
  }
  // M5: trusted sources (CLI flags, options passed in code) allow absolute
  // paths; GraphQL Config files get the strict rejection.
  if (trusted) {
    validateModuleSpecifierScheme(module, `${option}.module`);
  } else {
    validateModuleSpecifier(module, `${option}.module`);
  }
  if (typeof method !== "string" || method.length === 0) {
    throw new TypeError(
      `Option '${option}' requires a non-empty 'method' string.`,
    );
  }
  assertDiffMethodOptions(options, option);
  assertNotCoreDiffMethod(method, option);

  return {
    module,
    method,
    ...(options === undefined ? {} : { options }),
  };
};
