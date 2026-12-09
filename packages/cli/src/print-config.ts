/**
 * Printing of the resolved configuration, shared by `graphql-to-doc --print-config`
 * and `gqlmd config show`.
 *
 * @module print-config
 */
// @ts-expect-error TS1479
import { InvalidArgumentError } from "commander";

import type {
  CliOptions,
  ConfigFormat,
  GraphQLMarkdownCliOptions,
} from "@graphql-markdown/types";
import { buildConfig } from "@graphql-markdown/core";
import Logger from "@graphql-markdown/logger";

import {
  CONFIG_FORMATS,
  DEFAULT_CONFIG_FORMAT,
  formatConfig,
  maskSecrets,
} from "./config-format";
import type { RunContext } from "./watch";

/**
 * Description of the `--format` flag.
 */
export const FORMAT_FLAG_DESCRIPTION = `Output format of the printed configuration: ${CONFIG_FORMATS.join(", ")}`;

/**
 * Error message when `--format` is set without a print flag.
 */
export const FORMAT_WITHOUT_PRINT_MESSAGE =
  "--format requires --print-config." as const;

/**
 * Parses the value of `--format`.
 *
 * @param value - Raw flag value.
 * @returns The value as a {@link ConfigFormat}.
 * @throws When the value is not one of {@link CONFIG_FORMATS}.
 */
export const parseConfigFormat = (value: string): ConfigFormat => {
  if (!(CONFIG_FORMATS as readonly string[]).includes(value)) {
    throw new InvalidArgumentError(
      `--format expects one of ${CONFIG_FORMATS.join(", ")}, got "${value}".`,
    );
  }
  return value as ConfigFormat;
};

/**
 * Shape of the deprecated `config` option, read without the `@deprecated`
 * `CliOptions.config` declaration: this helper is the one place that has to read it.
 */
interface DeprecatedConfigFlag {
  config?: boolean;
}

/**
 * Reads the deprecated `config` option in one place.
 *
 * @param cliOptions - Options parsed from the command line.
 * @returns `true` when the deprecated `--config` flag is set.
 */
export const usesConfigFlag = (cliOptions?: CliOptions): boolean => {
  return (cliOptions as DeprecatedConfigFlag | undefined)?.config === true;
};

/**
 * Checks whether the options ask to print the configuration, through
 * `--print-config` or the deprecated `--config`.
 *
 * @param cliOptions - Options parsed from the command line.
 * @returns `true` when the configuration must be printed.
 */
export const isPrintConfig = (cliOptions?: CliOptions): boolean => {
  return cliOptions?.printConfig === true || usesConfigFlag(cliOptions);
};

/**
 * Resolves the configuration and prints it to stdout, without generating the
 * documentation and without sending telemetry.
 *
 * @param options - Options for configuring the GraphQL Markdown CLI.
 * @param cliOptions - Command-line options (override flags and `--format`).
 * @param loggerModule - Optional logger module to use.
 * @param context - Optional internal context (telemetry trigger, entry-point defaults).
 * @returns The resolved configuration.
 */
export const printGraphQLMarkdownConfig = async (
  options: GraphQLMarkdownCliOptions,
  cliOptions?: CliOptions,
  loggerModule?: string,
  context?: RunContext,
): Promise<Awaited<ReturnType<typeof buildConfig>>> => {
  await Logger(loggerModule);
  const config = await buildConfig(options, cliOptions, options.id, {
    ...context,
    skipTelemetry: true,
  });
  const format = cliOptions?.format ?? DEFAULT_CONFIG_FORMAT;
  const masked = maskSecrets(config);
  if (format === "inspect") {
    console.dir(masked, { depth: null });
  } else {
    process.stdout.write(`${await formatConfig(masked, format)}\n`);
  }
  return config;
};
