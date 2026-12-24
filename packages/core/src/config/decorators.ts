/**
 * The `decorators` option.
 *
 * @packageDocumentation
 */

import type {
  DecoratorDefinition,
  DecoratorPosition,
  Decorators,
  Maybe,
} from "@graphql-markdown/types";
import { RESERVED_SECTION_NAMES as PrinterReservedSectionNames } from "@graphql-markdown/printer-legacy";
import { DEFAULT_OPTIONS } from "./defaults.ts";

/**
 * Section keys owned by the printer, which a custom section/decorator cannot
 * claim. Shares `@graphql-markdown/printer-legacy`'s `RESERVED_SECTION_NAMES`
 * — the single source of truth for the built-in names — plus `"__proto__"`,
 * reserved only here: a config file declaring it is almost certainly a
 * mistake, whereas the printer deliberately supports it as a section id when
 * built directly (not via a config file), guarded by `Object.create(null)`.
 *
 * @internal
 */
const RESERVED_SECTION_NAMES: readonly string[] = [
  ...PrinterReservedSectionNames,
  "__proto__",
] as const;

/**
 * Validates an optional callback-typed decorator field (`predicate`, `resolve`).
 *
 * @internal
 *
 * @throws TypeError if the field is set and is not a function.
 */
const validateDecoratorCallback = (
  id: string,
  field: "predicate" | "resolve",
  value: unknown,
): void => {
  if (value !== undefined && typeof value !== "function") {
    throw new TypeError(
      `Decorator '${id}' option '${field}' must be a function.`,
    );
  }
};

/**
 * Validates a decorator's optional `position`.
 *
 * An invalid `position` fails silently downstream — a typo'd slot name never
 * matches in `printSlotDecorators`, and an unknown anchor is absorbed by
 * `getDecoratorsOrder`'s "append when not found" fallback — so it is checked
 * here instead, where a mistake can be reported.
 *
 * @internal
 *
 * @throws TypeError if `position` is set and is not exactly one of
 * `after`/`before`/`into`, as a non-empty string.
 */
const validateDecoratorPosition = (
  id: string,
  position: Maybe<DecoratorPosition>,
): void => {
  if (position === undefined || position === null) {
    return;
  }

  const anchors = (["after", "before", "into"] as const).filter(
    (key): boolean => {
      return position[key] !== undefined;
    },
  );

  const value = anchors.length === 1 ? position[anchors[0]] : undefined;

  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(
      `Decorator '${id}' option 'position' must set exactly one of 'after', 'before', or 'into' to a non-empty string.`,
    );
  }
};

/**
 * Validates a single decorator declaration.
 *
 * A config file is untrusted runtime JavaScript, so every malformed field is
 * a configuration error to report, not a value to silently ignore or coerce.
 *
 * @internal
 *
 * @throws Error or TypeError if the decorator id or any of its fields is malformed.
 */
const validateDecoratorEntry = (
  id: string,
  decorator: Maybe<DecoratorDefinition>,
): void => {
  if (id.length === 0) {
    throw new TypeError(
      "Option 'decorators' requires a non-empty id for each decorator.",
    );
  }

  if (RESERVED_SECTION_NAMES.includes(id)) {
    throw new Error(`Decorator id '${id}' is reserved, please use another id.`);
  }

  // The `!decorator` half narrows `decorator` from `Maybe<DecoratorDefinition>`
  // for every check below, and also catches a non-object entry (`null`, or
  // `undefined` from a conditional spread).
  if (!decorator || typeof decorator.render !== "function") {
    throw new TypeError(`Decorator '${id}' requires a 'render' function.`);
  }

  validateDecoratorCallback(id, "predicate", decorator.predicate);
  validateDecoratorCallback(id, "resolve", decorator.resolve);
  validateDecoratorPosition(id, decorator.position);
};

/**
 * Validates the top-level `decorators` option.
 *
 * The option is keyed by a free-form id — it is not required to name a
 * schema directive — and every entry must declare a `render` callback. An
 * invalid entry is a configuration error rather than something to silently
 * drop, as it would otherwise produce a page missing a section without any
 * indication why.
 *
 * @param decorators - the `decorators` option declared in the config file.
 *
 * @returns the validated decorators, or `undefined` when none is declared.
 *
 * @throws Error if an entry is malformed or claims a built-in section name.
 *
 * @example
 * ```js
 * getDecoratorsOption({
 *   responses: {
 *     predicate: hasDirectiveNamed("httpResponse"),
 *     title: "Responses",
 *     position: { after: "metadata" },
 *     render: (values) => values.map((v) => `- \`${v.code}\` ${v.description}`).join("\n"),
 *   },
 * });
 * ```
 */
export const getDecoratorsOption = (
  decorators: Maybe<Decorators>,
): Maybe<Decorators> => {
  // Only an absent option selects the default: a configuration file is runtime
  // JavaScript, so a falsy non-object such as `false` or `""` is a mistake worth
  // reporting rather than a silent way to disable the decorators.
  if (decorators === null || decorators === undefined) {
    return DEFAULT_OPTIONS.decorators;
  }

  if (typeof decorators !== "object" || Array.isArray(decorators)) {
    throw new TypeError("Option 'decorators' must be a map of decorator ids.");
  }

  // `Object.entries` skips the `__proto__` key of an object literal, which never
  // becomes an own property, so a decorator cannot claim it here either.
  Object.entries(decorators).forEach(
    ([id, decorator]: [string, Maybe<DecoratorDefinition>]): void => {
      validateDecoratorEntry(id, decorator);
    },
  );

  return decorators;
};
