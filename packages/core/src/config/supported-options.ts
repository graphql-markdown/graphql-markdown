/**
 * Rejection of unsupported configuration settings.
 *
 * @packageDocumentation
 */

import type { ConfigOptions } from "@graphql-markdown/types";
import { describeUnsupportedSettings } from "@graphql-markdown/utils";
import { DOCS_URL } from "./defaults.ts";

/**
 * Every supported top-level configuration key. Typed against `ConfigOptions`
 * so the compiler flags a key added to or removed from the interface.
 * @internal
 */
const CONFIG_OPTION_KEYS = {
  baseURL: true,
  changelog: true,
  decorators: true,
  diffMethod: true,
  docOptions: true,
  force: true,
  formatter: true,
  groupByDirective: true,
  homepage: true,
  id: true,
  linkRoot: true,
  loaders: true,
  metatags: true,
  onlyDocDirective: true,
  outputAdapter: true,
  pretty: true,
  printTypeOptions: true,
  rootPath: true,
  schema: true,
  skipDocDirective: true,
  telemetry: true,
  tmpDir: true,
} as const satisfies Record<keyof ConfigOptions, true>;

/**
 * Keys that `graphql-config` adds to every project extension object, on top of
 * the supported options.
 * @internal
 */
const GRAPHQL_CONFIG_PROJECT_KEYS = [
  "schema",
  "documents",
  "include",
  "exclude",
] as const;

/**
 * Throws when a configuration contains a top-level key that is not a supported setting.
 *
 * @param config - the merged configuration object to check.
 * @throws Error naming every unsupported setting, with a suggestion for likely typos, and the docs page listing supported ones.
 *
 * @example
 * ```typescript
 * assertSupportedOptions({ mdxParser: "./parser.js" });
 * // Error: Unsupported setting "mdxParser". See ...
 *
 * assertSupportedOptions({ foo: 1, mdxParser: "./parser.js" });
 * // Error: Unsupported settings "foo", "mdxParser". See ...
 *
 * assertSupportedOptions({ fromatter: "nuxt" });
 * // Error: Unsupported setting "fromatter" (did you mean "formatter"?). See ...
 * ```
 * @public
 */
export const assertSupportedOptions = (config: unknown): void => {
  const supported = new Set<string>([
    ...Object.keys(CONFIG_OPTION_KEYS),
    ...GRAPHQL_CONFIG_PROJECT_KEYS,
  ]);
  const unsupported = describeUnsupportedSettings(config ?? {}, supported);
  if (unsupported === undefined) {
    return;
  }
  const { label, names } = unsupported;
  throw new Error(
    `Unsupported ${label} ${names}. See ${DOCS_URL}/reference/settings for the list of supported settings.`,
  );
};
