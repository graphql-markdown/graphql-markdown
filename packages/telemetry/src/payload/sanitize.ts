import type { CliOptions, ConfigOptions } from "@graphql-markdown/types";

import { maskPointer } from "../loader.ts";
import {
  DEPRECATED_OPTIONS,
  DIFF_METHODS,
  FORMATTER_PRESETS,
  HIERARCHIES,
  KNOWN_LOADERS,
} from "./schema.ts";

export type Rule =
  | { kind: "any" } // shape-based masking
  | { kind: "enum"; values: readonly string[] }
  | { kind: "formatter" }
  | { kind: "loaders" }
  | { kind: "map"; value: Rule } // user-defined keys become `<key:n>`
  | { kind: "object"; fields: Record<string, Rule>; strict?: boolean } // known keys kept; unknown keys dropped when strict
  | { kind: "opaque" }
  | { kind: "path" }
  | { kind: "pointer" }
  | { kind: "scalar" } // boolean, number and null as-is; strings masked
  | { kind: "string" }
  | { kind: "url" };

export interface SanitizeResult {
  value: Record<string, unknown>;
  unknownKeys: number;
}

const MAX_DEPTH = 8;
const FORMATTER_PACKAGE = /^@graphql-markdown\/[a-z0-9-]+(\/[a-z0-9-]+)*$/;

/**
 * `graphql-config`'s `project.extension()` decorates the returned extension
 * object with these project-level fields (schema, documents, include,
 * exclude) regardless of whether the user's config sets them. `schema` is a
 * real graphql-markdown option and has its own rule; the other three are
 * graphql-config plumbing, not graphql-markdown options, so they are dropped
 * silently here rather than inflating `unknownKeys` on every run.
 */
const GRAPHQL_CONFIG_PROJECT_KEYS = new Set([
  "documents",
  "include",
  "exclude",
]);

const scalar: Rule = { kind: "scalar" };
const string: Rule = { kind: "string" };
const path: Rule = { kind: "path" };
const url: Rule = { kind: "url" };
const any: Rule = { kind: "any" };
const formatter: Rule = { kind: "formatter" };
const pointer: Rule = { kind: "pointer" };
const enumOf = (values: readonly string[]): Rule => {
  return { kind: "enum", values };
};
const deprecated = enumOf(DEPRECATED_OPTIONS);
export const CONFIG_RULES: Readonly<Record<keyof ConfigOptions, Rule>> = {
  baseURL: url,
  changelog: {
    kind: "object",
    strict: true, // only `source` is reported; every other key is dropped
    fields: {
      source: enumOf(["git", "snapshot"]),
    },
  },
  decorators: { kind: "map", value: any },
  diffMethod: enumOf(DIFF_METHODS),
  docOptions: {
    kind: "object",
    fields: {
      frontMatter: { kind: "map", value: any },
      index: scalar,
      generatorFrameworkName: string,
      generatorFrameworkVersion: string,
      categorySort: { kind: "enum", values: ["natural"] },
      sectionHeaderId: scalar,
    },
  },
  force: scalar,
  groupByDirective: {
    kind: "object",
    fields: { directive: string, field: string, fallback: string },
  },
  homepage: path,
  id: string,
  linkRoot: path,
  loaders: { kind: "loaders" },
  formatter,
  metatags: { kind: "opaque" }, // the number and shape of tags are not sent
  onlyDocDirective: string,
  outputAdapter: { kind: "opaque" },
  pretty: scalar,
  printTypeOptions: {
    kind: "object",
    fields: {
      deprecated,
      exampleSection: { kind: "map", value: string },
      hierarchy: enumOf(HIERARCHIES),
      parentTypePrefix: scalar,
      typeBadges: scalar,
    },
  },
  rootPath: path,
  schema: pointer,
  skipDocDirective: string,
  telemetry: scalar,
  tmpDir: path,
};

export const CLI_RULES: Readonly<Record<keyof CliOptions, Rule>> = {
  base: url,
  config: scalar,
  deprecated,
  diff: enumOf(DIFF_METHODS),
  force: scalar,
  format: scalar,
  groupByDirective: string,
  homepage: path,
  index: scalar,
  link: path,
  hierarchy: enumOf(HIERARCHIES),
  formatter,
  noParentType: scalar,
  noTypeBadges: scalar,
  noSectionId: scalar,
  pretty: scalar,
  printConfig: scalar,
  root: path,
  schema: pointer,
  skip: string,
  only: string,
  tmp: path,
  telemetry: scalar,
  watch: scalar,
  watchClean: scalar,
  watchInterval: scalar,
};

/** Masks a string by its shape: url, path or generic string. */
const maskString = (value: string): string => {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    return "<url>";
  }
  if (/[/\\]/.test(value) || value.startsWith(".")) {
    return "<path>";
  }
  return "<string>";
};

const isPlainObject = (value: object): boolean => {
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
};

const sanitizeFormatter = (value: string): string => {
  if (
    (FORMATTER_PRESETS as readonly string[]).includes(value) ||
    FORMATTER_PACKAGE.test(value)
  ) {
    return value;
  }
  return "<custom-formatter>";
};

const sanitizeLoaderName = (value: string): string => {
  return (KNOWN_LOADERS as readonly string[]).includes(value)
    ? value
    : "<custom-loader>";
};

/* eslint-disable @typescript-eslint/no-use-before-define -- mutual recursion */
const sanitizeLoaderEntry = (item: unknown, depth: number): unknown => {
  if (typeof item === "object" && item !== null && isPlainObject(item)) {
    const cfg = item as Record<string, unknown>;
    return {
      ...(cfg.module !== undefined && {
        module: sanitizeLoaders(cfg.module, depth + 2),
      }),
      ...(cfg.options !== undefined && {
        options: sanitizeValue(
          cfg.options,
          { kind: "map", value: any },
          depth + 2,
        ),
      }),
    };
  }
  return sanitizeLoaders(item, depth + 1);
};

const sanitizeLoaders = (value: unknown, depth: number): unknown => {
  if (typeof value === "string") {
    return sanitizeLoaderName(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      return sanitizeLoaders(item, depth + 1);
    });
  }
  if (typeof value === "object" && value !== null && isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[sanitizeLoaderName(key)] = sanitizeLoaderEntry(item, depth);
    }
    return out;
  }
  return sanitizeValue(value, any, depth);
};

const sanitizeStringByRule = (value: string, rule: Rule): string => {
  switch (rule.kind) {
    case "enum":
      return rule.values.includes(value) ? value : maskString(value);
    case "url":
      return "<url>";
    case "path":
      return "<path>";
    case "formatter":
      return sanitizeFormatter(value);
    default:
      return rule.kind === "string" ? "<string>" : maskString(value);
  }
};

/**
 * Sanitizes the value of a field declared by an object rule.
 * @param item - Raw field value.
 * @param fieldRule - Rule declared for the field.
 * @param depth - Current nesting depth.
 * @returns The sanitized value, or `undefined` when it must be dropped.
 */
const sanitizeKnownField = (
  item: unknown,
  fieldRule: Rule,
  depth: number,
): unknown => {
  return sanitizeValue(item, fieldRule, depth + 1);
};

/**
 * Sanitizes the value of a key not declared by the rule.
 * Strict object rules drop unknown keys; map rules use their value rule, others `any`.
 * @param item - Raw value.
 * @param rule - Rule of the enclosing object or map.
 * @param depth - Current nesting depth.
 * @returns The sanitized value, or `undefined` when it must be dropped.
 */
const sanitizeUnknownKey = (
  item: unknown,
  rule: Rule,
  depth: number,
): unknown => {
  if (rule.kind === "object" && rule.strict === true) {
    return undefined;
  }
  const itemRule = rule.kind === "map" ? rule.value : any;
  return sanitizeValue(item, itemRule, depth + 1);
};

const sanitizeObjectByRule = (
  value: object,
  rule: Rule,
  depth: number,
): Record<string, unknown> | "<object>" => {
  if (!isPlainObject(value)) {
    return "<object>";
  }
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (rule.kind === "object" && Object.hasOwn(rule.fields, key)) {
      const known = sanitizeKnownField(item, rule.fields[key], depth);
      if (known !== undefined) {
        out[key] = known;
      }
      continue;
    }
    const next = sanitizeUnknownKey(item, rule, depth);
    if (next !== undefined) {
      out[`<key:${n}>`] = next;
      n += 1;
    }
  }
  return out;
};

const sanitizePrimitive = (
  value: unknown,
): { handled: false } | { handled: true; value: unknown } => {
  if (value === null || typeof value === "boolean") {
    return { handled: true, value };
  }
  if (typeof value === "number") {
    return { handled: true, value: Number.isFinite(value) ? value : null };
  }
  if (typeof value === "function") {
    return { handled: true, value: "<function>" };
  }
  if (value === undefined) {
    return { handled: true, value: undefined };
  }
  if (typeof value === "symbol" || typeof value === "bigint") {
    return { handled: true, value: "<object>" };
  }
  return { handled: false };
};

const sanitizeValue = (value: unknown, rule: Rule, depth: number): unknown => {
  const primitive = sanitizePrimitive(value);
  if (primitive.handled) {
    return primitive.value;
  }
  if (depth > MAX_DEPTH || rule.kind === "opaque") {
    return typeof value === "string" ? "<string>" : "<object>";
  }
  return sanitizeByRule(value, rule, depth);
};

const sanitizeByRule = (value: unknown, rule: Rule, depth: number): unknown => {
  if (rule.kind === "pointer") {
    return maskPointer(value);
  }
  if (rule.kind === "loaders") {
    return sanitizeLoaders(value, depth);
  }
  if (typeof value === "string") {
    return sanitizeStringByRule(value, rule);
  }
  return sanitizeCollection(value, rule, depth);
};

const sanitizeCollection = (
  value: unknown,
  rule: Rule,
  depth: number,
): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => {
      return sanitizeValue(item, rule, depth + 1);
    });
  }
  if (typeof value === "object" && value !== null) {
    return sanitizeObjectByRule(value, rule, depth);
  }
  return "<object>";
};

/* eslint-enable @typescript-eslint/no-use-before-define */

/**
 * Sanitizes a config source. Top-level keys without a rule are dropped and
 * counted in `unknownKeys`.
 */
export const sanitizeConfig = (
  value: unknown,
  rules: Record<string, Rule>,
): SanitizeResult => {
  const result: SanitizeResult = { value: {}, unknownKeys: 0 };
  if (typeof value !== "object" || value === null) {
    return result;
  }
  for (const [key, item] of Object.entries(value)) {
    if (GRAPHQL_CONFIG_PROJECT_KEYS.has(key)) {
      continue;
    }
    if (!Object.hasOwn(rules, key)) {
      result.unknownKeys += 1;
      continue;
    }
    const next = sanitizeValue(item, rules[key], 0);
    if (next !== undefined) {
      result.value[key] = next;
    }
  }
  return result;
};
