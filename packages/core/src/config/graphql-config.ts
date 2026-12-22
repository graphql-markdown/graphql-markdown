/**
 * GraphQL Markdown configuration utilities
 *
 * This module provides utilities for loading and processing GraphQL configuration
 * using the graphql-config package.
 *
 * @module graphql-config
 */
import type {
  ClassName,
  ExtensionProjectConfig,
  GraphQLExtensionDeclaration,
  LoaderOption,
  Maybe,
  PackageConfig,
  PackageOptionsConfig,
} from "@graphql-markdown/types";

import { log } from "@graphql-markdown/logger";
import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import { OPTIONAL_DEPENDENCY_RANGES } from "../optional-dependencies.ts";
import {
  isLoaderString,
  isSchemaString,
  isSchemaObject,
} from "../directives/validation.ts";

// Kept out of static analysis so JSR does not turn the optional peer into a hard dependency.
const GRAPHQL_CONFIG_MODULE: string = "graphql-config";

interface GraphQLConfigModule {
  loadConfig: (options: Record<string, unknown>) => Promise<
    | {
        filepath?: string;
        getProject: (id: string) => {
          extension: (name: string) => ExtensionProjectConfig;
        };
      }
    | undefined
  >;
}

/**
 * The name of the GraphQL Markdown extension.
 * Used to identify the extension in graphql-config.
 */
const EXTENSION_NAME = "graphql-markdown" as const;

/**
 * GraphQL extension declaration for graphql-config.
 *
 * @returns The extension configuration object with name property.
 *
 * @example
 * ```typescript
 * // In graphql-config setup
 * const config = await loadConfig({
 *   extensions: [graphQLConfigExtension],
 * });
 * ```
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const graphQLConfigExtension: GraphQLExtensionDeclaration = () => {
  return { name: EXTENSION_NAME } as const;
};

/**
 * Resolved GraphQL Config file path per loaded configuration object.
 * Kept out of the configuration itself so it never reaches generator options or telemetry.
 */
const configFilepaths = new WeakMap<object, string>();

/**
 * Returns the GraphQL Config file path a configuration returned by {@link loadConfiguration} was read from.
 *
 * @param config - The configuration returned by `loadConfiguration`.
 * @returns The resolved file path, or `undefined` when unknown.
 */
export const getConfigFilepath = (
  config: Maybe<Readonly<ExtensionProjectConfig>>,
): string | undefined => {
  return config ? configFilepaths.get(config) : undefined;
};

/**
 * Options for controlling throw behavior when loading configuration.
 *
 * @interface ThrowOptions
 * @property throwOnMissing Whether to throw when the config file is missing.
 * @property throwOnEmpty Whether to throw when the config is empty.
 */
export interface ThrowOptions {
  throwOnMissing?: boolean;
  throwOnEmpty?: boolean;
}

/**
 * Default throw options for loading configuration.
 * @internal
 */
const DEFAULT_THROW_OPTIONS: ThrowOptions = {
  throwOnMissing: false,
  throwOnEmpty: false,
};

/**
 * Sets loader options for GraphQL Markdown loaders.
 *
 * This function takes a LoaderOption object and merges the provided options
 * with any existing options for each loader.
 *
 * @param loaders - The loader configuration object.
 * @param options - The package options to apply to loaders.
 * @returns The updated loader configuration.
 *
 * @example
 * ```typescript
 * const loaders = {
 *   TypeScriptLoader: {
 *     module: "@graphql-markdown/typescript-loader",
 *     options: { baseDir: "./src" }
 *   }
 * };
 * const options = { outputDir: "./docs" };
 * const updatedLoaders = setLoaderOptions(loaders, options);
 * // Result: loaders with { baseDir: "./src", outputDir: "./docs" }
 * ```
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const setLoaderOptions = (
  loaders: LoaderOption,
  options: PackageOptionsConfig,
): LoaderOption => {
  for (const loader in loaders) {
    if (isLoaderString(loaders[loader as ClassName])) {
      loaders[loader as ClassName] = {
        module: loaders[loader as ClassName],
        options,
      } as PackageConfig;
    } else {
      (loaders[loader as ClassName] as PackageConfig).options = {
        ...options,
        ...(loaders[loader as ClassName] as PackageConfig).options,
      };
    }
  }
  return loaders;
};

const warnIgnoredPointers = (count: number): void => {
  if (count > 1) {
    log(
      `Only the first schema pointer is used; ${count - 1} more ${count - 1 === 1 ? "was" : "were"} ignored.`,
      "warn",
    );
  }
};

/**
 * Loads the GraphQL Markdown configuration from graphql-config.
 *
 * This function attempts to load the GraphQL config and extract the
 * GraphQL Markdown extension configuration for the specified project ID.
 * It also normalizes schema configurations.
 *
 * @param id - The project ID to load configuration for.
 * @param options - Optional package options to apply.
 * @param throwOptions - Options for controlling throw behavior.
 * @returns The extension project configuration if found, otherwise `undefined`.
 *
 * @throws Will throw an error if throwOnMissing or throwOnEmpty is true and
 * the corresponding condition is met.
 *
 * @example
 * ```typescript
 * // Basic usage
 * const config = await loadConfiguration("my-project");
 *
 * // With options and throw behavior
 * const config = await loadConfiguration(
 *   "my-project",
 *   { baseDir: "./src" },
 *   { throwOnMissing: true, throwOnEmpty: false }
 * );
 * ```
 */
export const loadConfiguration = async (
  id: Maybe<string>,
  options?: Maybe<PackageOptionsConfig>,
  { throwOnMissing, throwOnEmpty }: ThrowOptions = DEFAULT_THROW_OPTIONS,
): Promise<Maybe<Readonly<ExtensionProjectConfig>>> => {
  let graphQLConfig: GraphQLConfigModule;

  if (typeof id !== "string") {
    return undefined;
  }

  try {
    // Resolved into a variable first: tsgo's CJS emit of `import(fn(x))` with
    // rewriteRelativeImportExtensions leaves `fn` unqualified (ReferenceError).
    const specifier = runtimeModuleSpecifier(
      GRAPHQL_CONFIG_MODULE,
      OPTIONAL_DEPENDENCY_RANGES[GRAPHQL_CONFIG_MODULE],
    );
    graphQLConfig = (await import(specifier)) as GraphQLConfigModule;
  } catch (error) {
    log(`Cannot load module 'graphql-config': ${(error as Error).message}`);
    return undefined;
  }

  const config = await graphQLConfig.loadConfig({
    ...options,
    extensions: [graphQLConfigExtension],
    throwOnMissing,
    throwOnEmpty,
  });

  if (!config) {
    return undefined;
  }

  try {
    const projectConfig: ExtensionProjectConfig = config
      .getProject(id)
      .extension(EXTENSION_NAME);

    if (Array.isArray(projectConfig.schema)) {
      const entries = projectConfig.schema as unknown[];
      const schema = entries[0];
      if (
        entries.length > 1 &&
        entries.every((entry) => {
          return isSchemaString(entry);
        })
      ) {
        projectConfig.schema = entries as string[];
      } else if (isSchemaString(schema)) {
        projectConfig.schema = schema;
        warnIgnoredPointers(entries.length);
      } else if (isSchemaObject(schema)) {
        projectConfig.schema = Object.keys(schema)[0];
        warnIgnoredPointers(entries.length);

        if (projectConfig.loaders) {
          projectConfig.loaders = setLoaderOptions(
            projectConfig.loaders,
            Object.values(schema)[0] as PackageOptionsConfig,
          );
        }
      }
    }

    if (config.filepath) {
      configFilepaths.set(projectConfig, config.filepath);
    }

    return projectConfig;
  } catch {
    return undefined;
  }
};
