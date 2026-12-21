/**
 * This module provides the CLI functionality for generating documentation from GraphQL schemas.
 * It exports utilities to run the documentation generator both programmatically and via CLI.
 *
 * @module cli
 * @see {@link https://graphql-markdown.dev | GraphQL Markdown Documentation}
 */

import type {
  CliOptions,
  GraphQLMarkdownCliOptions,
} from "@graphql-markdown/types";

import { Command, Option } from "./commander";

import {
  DEFAULT_POLL_INTERVAL_SEC,
  generateDocFromSchema,
  buildConfig,
} from "@graphql-markdown/core";
import Logger, { log, LogLevel } from "@graphql-markdown/logger";

import { addOverrideOptions } from "./config/override-options";
import {
  FORMAT_FLAG_DESCRIPTION,
  FORMAT_WITHOUT_PRINT_MESSAGE,
  isPrintConfig,
  parseConfigFormat,
  printGraphQLMarkdownConfig,
  usesConfigFlag,
} from "./config/print";
import { runWatchCommand } from "./watch/watch";
import type { RunContext } from "./watch/watch";
import { assertWatchFlags, parseWatchInterval } from "./watch/flags";

export { watchGraphQLMarkdown } from "./watch/watch";
export type { WatchHandle, WatchHooks } from "./watch/watch";
export type { WatchRunInfo } from "@graphql-markdown/core";
export { getChangelogCommand, runChangelogUpdate } from "./commands/changelog";
export type { ChangelogCommandDeps } from "./commands/changelog";

const COMMAND = "graphql-to-doc" as const;
const DESCRIPTION = "Generate GraphQL Schema Documentation" as const;
const DEFAULT_ID = "default" as const;

/**
 * Usage examples appended to the `graphql-to-doc` help.
 */
const GRAPHQL_TO_DOC_EXAMPLES = `
Examples:
  $ gqlmd graphql-to-doc
  $ gqlmd graphql-to-doc --schema ./schema.graphql --root ./docs
  $ gqlmd graphql-to-doc --watch
` as const;

/**
 * Description of the deprecated `--config` flag.
 */
const CONFIG_FLAG_DESCRIPTION =
  "Deprecated: use --print-config (or gqlmd config show)" as const;

/**
 * Description of the `--print-config` flag.
 */
const PRINT_CONFIG_FLAG_DESCRIPTION =
  "Print the resolved configuration (for debugging)" as const;

/**
 * Builds the warning logged when the deprecated `--config` flag is used.
 *
 * @param id - Project id of the command.
 * @param isStandalone - `true` under `gqlmd`, `false` under a framework CLI such as Docusaurus.
 * @returns The warning message, pointing to the replacement.
 */
const getConfigFlagDeprecation = (
  id: string | null | undefined,
  isStandalone: boolean,
): string => {
  const isDefaultId = id === undefined || id === null || id === DEFAULT_ID;
  const idOption = isDefaultId ? "" : ` --id ${id}`;
  const replacement = isStandalone
    ? `gqlmd config show${idOption}`
    : "--print-config";
  return `The --config flag is deprecated and will be removed in a future version. Use ${replacement} instead.`;
};

/**
 * Whether the `--config` deprecation warning was already logged, so that it
 * appears once per process.
 */
let configFlagWarned = false;

/**
 * Type representing the GraphQL Markdown CLI.
 *
 * @see {@link https://graphql-markdown.dev | GraphQL Markdown Documentation}
 */
export type GraphQLMarkdownCliType = Command;

export type { RunContext };

/**
 * Runs the GraphQL Markdown CLI to generate documentation from a GraphQL schema.
 *
 * Passing `cliOptions.config` (or `printConfig`) prints the configuration instead of generating
 * the documentation. `config` is deprecated: use `printConfig`.
 *
 * @param options - Options for configuring the GraphQL Markdown CLI.
 * @param cliOptions - Optional command-line options passed to the CLI.
 * @param loggerModule - Optional logger module to use.
 * @param context - Optional internal context (telemetry trigger, entry-point defaults).
 *
 * @returns The resolved configuration the documentation was generated with.
 *
 * @example
 * ```typescript
 * await runGraphQLMarkdown(
 *   { id: "custom" },
 *   { schema: "./schema.graphql", root: "./docs" },
 *   "custom-logger"
 * );
 * ```
 */
export const runGraphQLMarkdown = async (
  options: GraphQLMarkdownCliOptions,
  cliOptions?: CliOptions,
  loggerModule?: string,
  context?: RunContext,
): Promise<Awaited<ReturnType<typeof buildConfig>>> => {
  assertWatchFlags(cliOptions ?? {});
  if (cliOptions?.watch === true) {
    throw new Error("Use watchGraphQLMarkdown to run in watch mode.");
  }
  await Logger(loggerModule);

  if (isPrintConfig(cliOptions)) {
    return printGraphQLMarkdownConfig(
      options,
      cliOptions,
      loggerModule,
      context,
    );
  }

  const config = await buildConfig(options, cliOptions, options.id, context);
  await generateDocFromSchema({
    ...config,
    loggerModule,
  });

  return config;
};

/**
 * Tells whether a command is attached to a foreign (pre-v15) commander, such as
 * the commander v5 root of Docusaurus. A v15 command is recognised by its
 * `_lifeCycleHooks` property.
 *
 * @param command - The command to check.
 * @returns `true` when at least one ancestor is not a commander v15 command.
 */
const hasForeignAncestor = (command: Command): boolean => {
  for (
    let parent: Command | null = command.parent;
    parent !== null;
    parent = parent.parent
  ) {
    if (!("_lifeCycleHooks" in parent)) {
      return true;
    }
  }
  return false;
};

/**
 * Disables typo suggestions when an ancestor is a foreign (pre-v15) commander.
 *
 * Commander v15 builds suggestions by calling `createHelp()` on every ancestor,
 * which commander v5 (Docusaurus) lacks and would throw a TypeError. The check
 * runs at parse time, once the command is attached to its parent. Under a v15
 * root (`gqlmd`) suggestions stay enabled.
 *
 * @param command - The command to protect.
 */
const disableSuggestionsUnderForeignCommander = (command: Command): void => {
  const internals = command as unknown as {
    unknownOption: (flag: string) => never;
  };
  const unknownOption = internals.unknownOption.bind(command);
  internals.unknownOption = (flag: string): never => {
    if (hasForeignAncestor(command)) {
      command.showSuggestionAfterError(false);
    }
    return unknownOption(flag);
  };
};

/**
 * Configures and returns the GraphQL Markdown CLI.
 *
 * @param options - Options for configuring the GraphQL Markdown CLI.
 * @param loggerModule - Optional logger module to use.
 * @param customFormatter - Optional formatter package name used as the fallback when no CLI
 *   flag or configuration sets a formatter. When provided, registers the `--formatter` flag.
 * @param context - Optional internal context (telemetry trigger).
 *
 * @returns The configured CLI instance.
 *
 * @example
 * ```typescript
 * const cli = getGraphQLMarkdownCli(
 *   { id: "custom" },
 *   "custom-logger",
 *   "@graphql-markdown/formatters/docusaurus"
 * );
 * await cli.parseAsync(process.argv);
 * ```
 */
export const getGraphQLMarkdownCli = (
  options: GraphQLMarkdownCliOptions,
  loggerModule?: string,
  customFormatter?: string,
  context?: RunContext,
): GraphQLMarkdownCliType => {
  // Initialize logger asynchronously without blocking - non-critical operation
  Logger(loggerModule).catch((error: Error) => {
    // Logger initialization failure is non-critical, ignore it
    /* istanbul ignore next */
    console.debug("Warning: Logger initialization failed:", error);
  });

  const isDefaultId =
    !("id" in options) || ("id" in options && options.id === DEFAULT_ID);

  const cmd = isDefaultId ? COMMAND : `${COMMAND}:${options.id}`;
  const description = isDefaultId
    ? DESCRIPTION
    : `${DESCRIPTION} for configuration with id ${options.id}`;

  const command = addOverrideOptions(new Command(cmd).description(description))
    .option("--config", CONFIG_FLAG_DESCRIPTION)
    .option("--print-config", PRINT_CONFIG_FLAG_DESCRIPTION)
    .addOption(
      new Option("--format <format>", FORMAT_FLAG_DESCRIPTION).argParser(
        parseConfigFormat,
      ),
    )
    .option(
      "-w, --watch",
      "Regenerate when the schema changes (development only)",
    )
    .option(
      "--watch-interval <seconds>",
      `Seconds between two polls of a remote schema (default: ${DEFAULT_POLL_INTERVAL_SEC}, requires --watch)`,
      parseWatchInterval,
    )
    .option(
      "--watch-clean",
      "Empty the output folder on the first run (requires --watch)",
    )
    .option("--no-telemetry", "Disable anonymous usage telemetry")
    .addHelpText("after", GRAPHQL_TO_DOC_EXAMPLES);

  if (typeof customFormatter === "string") {
    command.option(
      "--formatter <formatter>",
      `Set formatter package (default: "${customFormatter}")`,
    );
  }

  const runAction = async (cliOptions: CliOptions): Promise<void> => {
    // commander defaults a negatable option to true; only `false` is meaningful
    if (cliOptions.telemetry !== false) {
      delete cliOptions.telemetry;
    }
    if (cliOptions.format !== undefined && !isPrintConfig(cliOptions)) {
      throw new Error(FORMAT_WITHOUT_PRINT_MESSAGE);
    }
    assertWatchFlags(cliOptions);

    if (usesConfigFlag(cliOptions) && !configFlagWarned) {
      configFlagWarned = true;
      log(
        getConfigFlagDeprecation(options.id, context?.trigger === "cli"),
        LogLevel.warn,
      );
    }
    const runContext = {
      ...context,
      defaults: { ...context?.defaults, formatter: customFormatter },
    };
    if (cliOptions.watch === true) {
      await runWatchCommand(options, cliOptions, loggerModule, runContext);
      return;
    }
    await runGraphQLMarkdown(options, cliOptions, loggerModule, runContext);
  };

  command.action(async (cliOptions: CliOptions) => {
    try {
      await runAction(cliOptions);
    } catch (error: unknown) {
      // Commander v5 does not await the action: a throw would be an unhandled
      // rejection printed with its stack. Under gqlmd, program.ts prints it.
      if (!hasForeignAncestor(command)) {
        throw error;
      }
      log(
        error instanceof Error ? error.message : String(error),
        LogLevel.error,
      );
      process.exitCode = 1;
    }
  });

  disableSuggestionsUnderForeignCommander(command);

  // When used as a subcommand of an older commander version (e.g. Docusaurus
  // v2/v3 ship commander v5), many v15 methods call _getCommandAndAncestors()
  // and then access v15-only properties (_lifeCycleHooks, _checkForConflicting-
  // LocalOptions, etc.) on each ancestor, crashing on v5 nodes. Override
  // _getCommandAndAncestors to stop the walk at ancestors lacking _lifeCycleHooks
  // (the marker that distinguishes a v15-initialised Command from earlier ones).

  (command as unknown as Record<string, unknown>)._getCommandAndAncestors =
    function (this: Command): Command[] {
      const result: Command[] = [this];
      for (
        let parent: Command | null = this.parent;
        parent !== null && "_lifeCycleHooks" in parent;
        parent = parent.parent
      ) {
        result.push(parent);
      }
      return result;
    };

  return command;
};
