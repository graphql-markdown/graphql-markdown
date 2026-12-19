/**
 * Library for GraphQL schema loading and `loaders` config processing.
 *
 * @packageDocumentation
 */

import type { GraphQLObjectType } from "graphql";
import { GraphQLSchema, OperationTypeNode } from "graphql";
import { loadSchema as asyncLoadSchema } from "@graphql-tools/load";
import { runtimeModuleSpecifier } from "@graphql-markdown/utils";
import type {
  GraphQLSchemaConfig,
  Loader,
  LoaderOption,
  LoadSchemaOptions,
  Maybe,
  PackageOptionsConfig,
} from "@graphql-markdown/types";

export interface LoadSchemaConfig extends LoadSchemaOptions {
  rootTypes?: Partial<Record<OperationTypeNode, string>>;
}

/**
 * Matches a URL scheme prefix (`data:`, `http:`, `node:`, …). A scheme makes
 * `import()` execute inline code or fetch a remote module instead of
 * resolving a package or a local file, which a configuration file must never
 * be able to trigger.
 */
const MODULE_SPECIFIER_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/**
 * Char code below which characters are C0 controls (U+0000–U+001F), which
 * WHATWG URL parsing strips anywhere in a module specifier.
 */
const C0_CONTROL_CHAR_CODE_BOUND = 0x20;
/** Char code of the space (U+0020), stripped at a specifier's edges. */
const SPACE_CHAR_CODE = 0x20;

/**
 * Tells whether a specifier contains characters that WHATWG URL parsing
 * removes before scheme detection: any C0 control (U+0000–U+001F) anywhere in
 * the string — tab, LF and CR are removed even mid-string — or a space
 * (U+0020) at either end. Node's `import()` applies this normalization to the
 * specifier, so `" data:text/javascript,…"` or `"da\tta:…"` evade the anchored
 * {@link MODULE_SPECIFIER_SCHEME} regex yet still execute as a `data:` URL.
 * Such specifiers are rejected outright, never normalized.
 *
 * Keep in sync with the same guard in `@graphql-markdown/core`'s
 * `validateModuleSpecifierScheme` and `@graphql-markdown/utils`'s
 * `runtimeModuleSpecifier`.
 */
const hasStrippableChars = (specifier: string): boolean => {
  for (let index = 0; index < specifier.length; index++) {
    const code = specifier.charCodeAt(index);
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
 * Rejects a loader specifier that uses a URL scheme (`data:`, `http:`,
 * `https:`, `file:`, `node:`, …): a scheme would make `import()` execute
 * inline code or fetch a remote module.
 *
 * Also rejects specifiers containing characters the WHATWG URL parser removes
 * before scheme detection (leading/trailing C0 controls or space, embedded
 * tab/LF/CR): Node's `import()` normalizes them away, so they would bypass
 * the anchored scheme regex while still executing (e.g.
 * `" data:text/javascript,…"`).
 *
 * Defense in depth at the `import()` sink, for programmatic use that bypasses
 * config parsing. It mirrors the scheme check `@graphql-markdown/core` applies
 * at its own import sites; it is implemented locally because core depends on
 * this package and cannot be imported from here. Config-file values are
 * already restricted to bare package names and `./` / `../` relative paths at
 * the config parsing boundary; absolute paths remain allowed here, as they
 * are a supported programmatic pattern.
 *
 * @param specifier - The raw loader specifier, before {@link runtimeModuleSpecifier}.
 * @param option - The configuration option the specifier comes from, used in
 *   the error message (e.g. `loaders.GraphQLFileLoader`).
 * @throws Error when the specifier uses a URL scheme, or contains leading/
 *   trailing whitespace or control characters.
 */
const validateLoaderSpecifierScheme = (
  specifier: string,
  option: string,
): void => {
  // Guard first: characters the URL parser strips or removes would hide a
  // scheme from the anchored regex below while import() still executes it.
  if (hasStrippableChars(specifier)) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": leading or trailing whitespace, or control characters, are not allowed. Use a bare package name or a path relative to the current working directory, starting with "./" or "../".`,
    );
  }
  const scheme = MODULE_SPECIFIER_SCHEME.exec(specifier)?.[1];
  // A single letter is a Windows drive letter, not a URL scheme.
  if (scheme !== undefined && scheme.length > 1) {
    throw new Error(
      `Invalid module specifier "${specifier}" for "${option}": the "${scheme}:" URL scheme is not allowed. Use a bare package name or a path relative to the current working directory, starting with "./" or "../".`,
    );
  }
};

/**
 * Wrapper method for `@graphql-tools/load.loadSchema` to load asynchronously a GraphQL Schema from a source.
 * The wrapper will load the schema using the loader declared in `options`.
 * If `rootTypes` is set in the options, then the schema root types will be overridden to generate custom GraphQL schema.
 *
 * @param schemaLocation - the schema location pointer matching the loader.
 * @param options - the schema `loaders`, and optional `rootTypes` override.
 *
 * @returns a GraphQL schema.
 *
 * @example
 * ```js
 * import { loadSchema } from "@graphql-markdown/utils/graphql"
 *
 * const schema = await loadSchema("schema.graphql", {
 *   loaders: [new GraphQLFileLoader()],
 *   rootTypes: { query: "Root", subscription: "" },
 * });
 * ```
 */

/**
 *
 */
export const loadSchema = async (
  schemaLocation: string[] | string,
  options: LoadSchemaConfig,
): Promise<GraphQLSchema> => {
  let rootTypes: Partial<Record<OperationTypeNode, string>> | undefined;
  let loadOptions: LoadSchemaConfig = options;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (options !== null && "rootTypes" in options) {
    const { rootTypes: rt, ...rest } = options;
    rootTypes = rt;
    loadOptions = rest;
  }

  const schema: GraphQLSchema = await asyncLoadSchema(
    schemaLocation,
    loadOptions,
  );

  if (!rootTypes) {
    return schema;
  }

  const schemaConfig = schema.toConfig();
  const config: Readonly<GraphQLSchemaConfig> = {
    ...schemaConfig,
    query: schema.getType(
      rootTypes.query ?? OperationTypeNode.QUERY,
    ) as GraphQLObjectType<unknown, unknown>,
    mutation: schema.getType(
      rootTypes.mutation ?? OperationTypeNode.MUTATION,
    ) as GraphQLObjectType<unknown, unknown>,
    subscription: schema.getType(
      rootTypes.subscription ?? OperationTypeNode.SUBSCRIPTION,
    ) as GraphQLObjectType<unknown, unknown>,
  };

  return new GraphQLSchema(config);
};
/**
 * Asynchronously returns a valid loaders list for {@link loadSchema} based on the plugin config.
 * Import each loader package, and instantiate a loader object.
 *
 * @param loadersList - the list of loaders defined in the plugin config.
 *
 * @returns a list of loader objects.
 *
 * @throws an `Error` if no loader has been loaded, or if an error occurred while importing loaders.
 *
 * @example
 * ```js
 * import { getDocumentLoaders, loadSchema } from "@graphql-markdown/utils/graphql"
 *
 * const loaderList = {
 *   GraphQLFileLoader: "@graphql-tools/graphql-file-loader",
 * };
 *
 * const loaders = await getDocumentLoaders(loaderList);
 *
 * const schema = await loadSchema("schema.graphql", {
 *   loaders,
 *   rootTypes: { query: "Root", subscription: "" },
 * });
 * ```
 */

/**
 *
 */
export const getDocumentLoaders = async (
  loadersList: Maybe<LoaderOption>,
): Promise<Maybe<LoadSchemaOptions>> => {
  const loaders: Loader[] = [];
  const loaderOptions: PackageOptionsConfig = {};

  if (typeof loadersList !== "object" || loadersList === null) {
    return undefined;
  }

  const entries: {
    className: string;
    specifier: string;
    options: unknown;
  }[] = [];

  for (const [className, graphqlDocumentLoader] of Object.entries(
    loadersList,
  )) {
    if (typeof graphqlDocumentLoader === "string") {
      validateLoaderSpecifierScheme(
        graphqlDocumentLoader,
        `loaders.${className}`,
      );
      // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
      // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
      const specifier = runtimeModuleSpecifier(graphqlDocumentLoader);
      entries.push({ className, specifier, options: undefined });
    } else {
      if (
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        graphqlDocumentLoader.module === undefined ||
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        graphqlDocumentLoader.module === null
      ) {
        throw new TypeError(
          `Wrong format for plugin loader "${className}", it should be {module: String, options?: Object}`,
        );
      }
      validateLoaderSpecifierScheme(
        graphqlDocumentLoader.module,
        `loaders.${className}`,
      );
      const specifier = runtimeModuleSpecifier(graphqlDocumentLoader.module);
      entries.push({
        className,
        specifier,
        options: graphqlDocumentLoader.options,
      });
    }
  }

  const modules = await Promise.all(
    entries.map(async ({ specifier }) => {
      return import(specifier);
    }),
  );

  for (const [i, { className, options }] of entries.entries()) {
    loaders.push(new modules[i][className]());
    if (options !== undefined) {
      Object.assign(loaderOptions, options);
    }
  }

  if (loaders.length < 1) {
    throw new Error("No GraphQL document loaders available.");
  }
  return { ...loaderOptions, loaders };
};
