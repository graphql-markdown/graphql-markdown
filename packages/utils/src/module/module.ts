/**
 * Runtime module specifier helpers.
 *
 * @packageDocumentation
 */

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Matches a relative path (`./` or `../`, with `/` or `\\` separators).
 */
const RELATIVE_PATH = /^\.{1,2}[/\\]/;

/**
 * Matches absolute paths, URLs and already prefixed specifiers, left untouched on Deno.
 */
const PASSTHROUGH = /^(?:\/|(?:file|http|https|jsr|npm|node|data):)/;

/**
 * Char code below which characters are C0 controls (U+0000–U+001F), which
 * WHATWG URL parsing strips anywhere in a module specifier.
 */
export const C0_CONTROL_CHAR_CODE_BOUND = 0x20;
/** Char code of the space (U+0020), stripped at a specifier's edges. */
export const SPACE_CHAR_CODE = 0x20;

/**
 * Tells whether a specifier contains characters that WHATWG URL parsing
 * removes before scheme detection: any C0 control (U+0000–U+001F) anywhere in
 * the string — tab, LF and CR are removed even mid-string — or a space
 * (U+0020) at either end. Node's `import()` applies this normalization to the
 * specifier, so `" data:text/javascript,…"` or `"da\tta:…"` evade an anchored
 * scheme regex in callers yet still execute as a `data:` URL. Such specifiers
 * are rejected outright, never normalized.
 *
 * This is the single source of truth for the guard, shared by
 * `@graphql-markdown/utils`'s `runtimeModuleSpecifier`,
 * `@graphql-markdown/core`'s `validateModuleSpecifierScheme`,
 * `@graphql-markdown/cli`'s changelog command and
 * `@graphql-markdown/graphql`'s `validateLoaderSpecifierScheme`; consumers
 * import it from here instead of reimplementing it.
 */
export const hasStrippableChars = (specifier: string): boolean => {
  for (let index = 0; index < specifier.length; index++) {
    const code = specifier.codePointAt(index)!;
    // C0 control: stripped at the edges; tab, LF and CR are removed anywhere.
    if (code < C0_CONTROL_CHAR_CODE_BOUND) {
      return true;
    }
    // Leading or trailing space: stripped before scheme detection. A space
    // inside the specifier is left untouched by the URL parser and remains
    // valid in a path.
    if (
      code === SPACE_CHAR_CODE &&
      (index === 0 || index === specifier.length - 1)
    ) {
      return true;
    }
  }
  return false;
};

/**
 * Resolves a module specifier for dynamic `import()` at runtime.
 *
 * A relative path (`./` or `../`) is resolved from `cwd` (by default the current working
 * directory) and returned as a `file:` URL. `import()` would otherwise resolve it from the importing module, a file
 * inside the installed package, so a path set in the user's configuration would not be found.
 *
 * Node.js and Bun resolve bare names from `node_modules`, but Deno does not resolve them from
 * inside a JSR package. On Deno, `@graphql-markdown/*` names are prefixed with `jsr:` and other
 * bare names with `npm:`. Absolute, URL and already prefixed specifiers are untouched.
 *
 * @remarks
 * **Security: this function performs no scheme validation.** It deliberately
 * passes through specifiers with a URL scheme (`data:`, `http:`, `https:`,
 * `file:`, `node:`, `jsr:`, `npm:`) and absolute paths, untouched. Callers
 * must validate specifiers before calling this function, and it should only be
 * called with pre-validated specifiers (bare package names or `./` / `../`
 * relative paths). Never pass it a specifier taken from an untrusted
 * configuration file without validating it first: a `data:` or `http:`
 * specifier would make the subsequent `import()` execute inline or remote
 * code.
 *
 * The one check performed here rejects specifiers containing characters the
 * WHATWG URL parser strips or removes before scheme detection (leading/
 * trailing C0 controls or space, embedded tab/LF/CR): Node's `import()`
 * normalizes them away, so they would bypass a caller's anchored scheme regex
 * while still executing (e.g. `" data:text/javascript,…"`). This guard runs
 * before the {@link PASSTHROUGH} test, which such specifiers could otherwise
 * reach on Deno, and before the untouched passthrough on Node.js.
 *
 * @param name - the module specifier.
 * @param range - optional version range inserted after the package name (e.g. `^3.8.3`).
 * @param cwd - optional directory a relative path is resolved from, instead of `process.cwd()`.
 *
 * @returns the specifier to pass to `import()`.
 *
 * @throws Error when the specifier contains leading/trailing whitespace or
 *   control characters that the URL parser would strip before scheme detection.
 *
 * @example
 * ```ts
 * runtimeModuleSpecifier("prettier", "^3.8.3"); // Deno: "npm:prettier@^3.8.3", else "prettier"
 * runtimeModuleSpecifier("./lib/custom-mdx.cjs"); // "file:///<cwd>/lib/custom-mdx.cjs"
 * ```
 */
export const runtimeModuleSpecifier = (
  name: string,
  range?: string,
  cwd?: string,
): string => {
  // Guard first: characters the URL parser strips or removes would hide a
  // scheme from a caller's anchored regex while import() still executes it.
  if (hasStrippableChars(name)) {
    throw new Error(
      `Invalid module specifier "${name}": leading or trailing whitespace, or control characters, are not allowed. Use a bare package name or a path relative to the current working directory, starting with "./" or "../".`,
    );
  }
  if (RELATIVE_PATH.test(name)) {
    return pathToFileURL(resolve(cwd ?? process.cwd(), name)).href;
  }

  if (!("Deno" in globalThis) || PASSTHROUGH.test(name)) {
    return name;
  }

  const prefix = name.startsWith("@graphql-markdown/") ? "jsr:" : "npm:";
  if (range === undefined || range === "") {
    return `${prefix}${name}`;
  }

  const segments = name.split("/");
  const count = name.startsWith("@") ? 2 : 1;
  const pkg = segments.slice(0, count).join("/");
  const subpath = segments.slice(count).map((segment) => {
    return `/${segment}`;
  });
  return `${prefix}${pkg}@${range}${subpath.join("")}`;
};
