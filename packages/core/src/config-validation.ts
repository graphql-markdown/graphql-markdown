/**
 * Shared configuration validation helpers.
 *
 * @packageDocumentation
 */

import { hasStrippableChars } from "@graphql-markdown/utils";
import type { DiffMethodConfig, TypeDiffMethod } from "@graphql-markdown/types";

/**
 * Levenshtein distance between two strings, compared case-insensitively.
 * @internal
 */
const editDistance = (a: string, b: string): number => {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  let previous = Array.from({ length: right.length + 1 }, (_, index) => {
    return index;
  });
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[right.length];
};

/** Keys this short are too easily confused to tolerate more than one typo. */
const SHORT_KEY_MAX_LENGTH = 4;

/**
 * Returns the supported setting closest to `key` when it looks like a typo,
 * i.e. within one edit for short names and two for longer ones.
 * @internal
 */
const suggestSetting = (
  key: string,
  supported: ReadonlySet<string>,
): string | undefined => {
  const maxDistance = key.length > SHORT_KEY_MAX_LENGTH ? 2 : 1;
  let best: string | undefined;
  let bestDistance = maxDistance + 1;
  for (const candidate of supported) {
    const distance = editDistance(key, candidate);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
};

/**
 * Describes a malformed config value for an error message.
 *
 * @param value - The malformed value (any type: config files are untrusted).
 * @returns `"an array"` for arrays, else the stringified value.
 * @internal
 */
export const describeInvalidValue = (value: unknown): string => {
  return Array.isArray(value) ? "an array" : String(value);
};

/**
 * Finds the unsupported keys of a config object and formats them for an error
 * message, appending a "did you mean" suggestion when a supported setting
 * looks like a typo.
 *
 * @param config - The config object to check.
 * @param supported - The supported setting names.
 * @returns The singular/plural `label` and the comma-separated `names`, or
 *   `undefined` when every key is supported.
 * @internal
 */
export const describeUnsupportedSettings = (
  config: unknown,
  supported: Set<string>,
): { label: string; names: string } | undefined => {
  const unsupported = Object.keys(config as Record<string, unknown>).filter(
    (key) => {
      return !supported.has(key);
    },
  );
  if (unsupported.length === 0) {
    return undefined;
  }
  const label = unsupported.length === 1 ? "setting" : "settings";
  const names = unsupported
    .map((key) => {
      const suggestion = suggestSetting(key, supported);
      return suggestion === undefined
        ? `"${key}"`
        : `"${key}" (did you mean "${suggestion}"?)`;
    })
    .join(", ");
  return { label, names };
};

/**
 * Matches a URL scheme prefix (`data:`, `http:`, `node:`, …). A scheme makes
 * `import()` execute inline code or fetch a remote module instead of
 * resolving a package or a local file, which a configuration file must never
 * be able to trigger.
 * @internal
 */
const MODULE_SPECIFIER_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/**
 * Returns the URL scheme of a module specifier, if any. A single letter is a
 * Windows drive letter, not a URL scheme.
 * @internal
 */
const moduleSchemeOf = (specifier: string): string | undefined => {
  const scheme = MODULE_SPECIFIER_SCHEME.exec(specifier)?.[1];
  return scheme !== undefined && scheme.length > 1 ? scheme : undefined;
};

const MODULE_SPECIFIER_HINT =
  'Use a bare package name or a path relative to the current working directory, starting with "./" or "../".';

/**
 * Rejects a module specifier that uses a URL scheme (`data:`, `http:`,
 * `https:`, `file:`, `node:`, …): a scheme would make `import()` execute
 * inline code or fetch a remote module.
 *
 * Also rejects specifiers containing characters the WHATWG URL parser removes
 * before scheme detection (leading/trailing C0 controls or space, embedded
 * tab/LF/CR): Node's `import()` normalizes them away, so they would bypass
 * the anchored scheme regex while still executing (e.g.
 * `" data:text/javascript,…"`).
 *
 * This is the check applied at the import sites, as defense in depth for
 * programmatic use that bypasses {@link buildConfig}: programmatic callers
 * are trusted code, but no caller should be able to smuggle inline or remote
 * code through a specifier. Absolute paths remain allowed here — they are a
 * supported programmatic pattern — and are rejected only at the config
 * parsing boundary, by {@link validateModuleSpecifier}.
 *
 * @param specifier - The module specifier to validate.
 * @param option - The configuration option the specifier comes from, used in
 *   the error message (e.g. `diffMethod.module`, `formatter`, `loaders`).
 * @throws Error when the specifier uses a URL scheme, or contains leading/
 *   trailing whitespace or control characters.
 */
export const validateModuleSpecifierScheme = (
  specifier: string,
  option: string,
): void => {
  // Guard first: characters the URL parser strips or removes would hide a
  // scheme from the anchored regex below while import() still executes it.
  if (hasStrippableChars(specifier)) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": leading or trailing whitespace, or control characters, are not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
  const scheme = moduleSchemeOf(specifier);
  if (scheme !== undefined) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": the "${scheme}:" URL scheme is not allowed. ${MODULE_SPECIFIER_HINT}`,
    );
  }
};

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
 * rejected: a configuration file — which may be a plain data file such as
 * `.graphqlrc.yml` rather than code — must not be able to make `import()`
 * fetch a remote module, execute inline code, or load a file outside the
 * project and its installed packages. A `./x.js` path or an installed
 * package may still run repo-local code: that is the same trust level as the
 * repository itself, and is not blocked here.
 *
 * Trusted sources (CLI flags, JS config files) use the permissive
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
  // M5: trusted sources (CLI flags, JS config files) allow absolute paths;
  // untrusted data config files (.graphqlrc.yml) get the strict rejection.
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
