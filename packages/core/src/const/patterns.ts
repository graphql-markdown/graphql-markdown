/**
 * Regular expressions and string patterns used throughout the core package.
 *
 * This module centralizes all regex patterns and constants to ensure consistency
 * and simplify maintenance when patterns need to be updated.
 *
 * @packageDocumentation
 */

/**
 * Central repository of regex patterns used for configuration parsing and string transformation.
 *
 * @example
 * ```typescript
 * import { PATTERNS } from "@graphql-markdown/core/const/patterns";
 *
 * const match = PATTERNS.DIRECTIVE_NAME.exec("@myDirective");
 * ```
 */
export const PATTERNS = {
  /**
   * Matches directive names with named capture groups.
   * Captures the directive name after the \@ symbol.
   *
   * Pattern: `^\@(?<directive>\w+)$`
   * @example
   * - "\@tag" matches → directive: "tag"
   * - "\@myDirective" matches → directive: "myDirective"
   * - "\@" does not match
   * - "tag" does not match
   */
  DIRECTIVE_NAME: /^@(?<directive>\w+)$/ as RegExp, // NOSONAR: S5843

  /**
   * Matches group-by directive format with directive name, field, and optional fallback.
   * Groups: (1) directive name, (2) field name, (3) optional fallback
   *
   * Pattern: `^\@(\w+)\((\w+)(?:\|=(\w+))?\)$`
   * @example
   * - "\@tag(name)" matches → ["\@tag(name)", "tag", "name", undefined]
   * - "\@category(type|=Other)" matches → ["\@category(type|=Other)", "category", "type", "Other"]
   * - "\@tag()" does not match
   * - "tag(name)" does not match
   */
  GROUP_BY_DIRECTIVE: /^@(\w+)\((\w+)(?:\|=(\w+))?\)$/ as RegExp, // NOSONAR: S5843
} as const;

/**
 * String constants used for configuration parsing and defaults.
 */
export const CONFIG_CONSTANTS = {
  /**
   * Default fallback group name used when groupByDirective is configured.
   * Items without the grouping directive are assigned to this group.
   */
  DEFAULT_GROUP: "Miscellaneous" as const,
} as const;
