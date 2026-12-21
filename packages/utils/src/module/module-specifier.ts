/**
 * Pure validation of module specifiers passed to dynamic `import()`.
 *
 * @packageDocumentation
 */

import { hasStrippableChars } from "./module.ts";

/**
 * Matches a URL scheme prefix (`data:`, `http:`, `node:`, …). A scheme makes
 * `import()` execute inline code or fetch a remote module instead of
 * resolving a package or a local file, which a configuration file must never
 * be able to trigger.
 */
export const MODULE_SPECIFIER_SCHEME: RegExp = /^([a-z][a-z0-9+.-]*):/i;

/** Hint appended to every module specifier validation error. */
export const MODULE_SPECIFIER_HINT: string =
  'Use a bare package name or a path relative to the current working directory, starting with "./".';

/**
 * Returns the URL scheme of a module specifier, if any. A single letter is a
 * Windows drive letter, not a URL scheme.
 *
 * @param specifier - The module specifier to inspect.
 * @returns The scheme (without the colon), or `undefined`.
 */
export const moduleSchemeOf = (specifier: string): string | undefined => {
  const scheme = MODULE_SPECIFIER_SCHEME.exec(specifier)?.[1];
  return scheme !== undefined && scheme.length > 1 ? scheme : undefined;
};

/**
 * Rejects a module specifier that uses a URL scheme (`data:`, `http:`,
 * `https:`, `file:`, `node:`, …): a scheme would make `import()` execute
 * inline code or fetch a remote module.
 *
 * Also rejects specifiers containing characters the WHATWG URL parser removes
 * before scheme detection (leading/trailing C0 controls or space, embedded
 * tab/LF/CR): Node's `import()` normalizes them away, so they would bypass
 * the anchored scheme regex while still executing (e.g.
 * `" data:text/javascript,…"`). Absolute paths remain allowed.
 *
 * @param specifier - The module specifier to validate.
 * @param option - The configuration option the specifier comes from, used in
 *   the error message.
 * @throws Error when the specifier uses a URL scheme, or contains leading/
 *   trailing whitespace or control characters.
 */
export const validateModuleSpecifierScheme = (
  specifier: string,
  option: string,
): void => {
  // Guard first: characters the URL parser strips or removes would hide a
  // scheme from the anchored regex while import() still executes it.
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
