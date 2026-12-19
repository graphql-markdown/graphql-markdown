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

// Commander v15 is ESM-only; this package requires Node.js >=22.12.0 which
// supports synchronous require(esm) natively. TypeScript's node16 module mode
// does not model this capability, so the error is suppressed intentionally.
// @ts-expect-error TS1378
import { Command } from "commander";

import {
  DEFAULT_POLL_INTERVAL_SEC,
  generateDocFromSchema,
  buildConfig,
} from "@graphql-markdown/core";
import Logger from "@graphql-markdown/logger";

import { runWatchCommand } from "./watch";
import type { RunContext } from "./watch";
import { assertWatchFlags, parseWatchInterval } from "./watch-flags";

export { watchGraphQLMarkdown } from "./watch";
export type { WatchHandle, WatchHooks } from "./watch";
export type { WatchRunInfo } from "@graphql-markdown/core";
export { getChangelogCommand, runChangelogUpdate } from "./changelog-command";
export type { ChangelogCommandDeps } from "./changelog-command";

const COMMAND = "graphql-to-doc" as const;
const DESCRIPTION = "Generate GraphQL Schema Documentation" as const;
const DEFAULT_ID = "default" as const;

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
  const config = await buildConfig(options, cliOptions, options.id, context);

  if (cliOptions?.config) {
    console.dir(config, { depth: null });
    return config;
  }

  await generateDocFromSchema({
    ...config,
    loggerModule,
  });

  return config;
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

  const command = new Command(cmd)
    .description(description)
    .option("-s, --schema <schema>", "Schema location")
    .option("-r, --root <rootPath>", "Root folder for doc generation")
    .option("-b, --base <baseURL>", "Base URL to be used by static generator")
    .option("-l, --link <linkRoot>", "Root for links in documentation")
    .option("-h, --homepage <homepage>", "File location for doc landing page")
    .option(
      "--hierarchy <hierarchy>",
      "Schema entity hierarchy: `api`, `entity`, `flat`",
    )
    .option("--noParentType", "Disable parent type name as field prefix")
    .option("--noTypeBadges", "Disable badges for types")
    .option("--noSectionId", "Disable custom section header IDs for permalinks")
    .option("--index", "Enable generated index for categories")
    .option("-f, --force", "Force document generation")
    .option(
      "-d, --diff <diffMethod>",
      "Set diff method: `NONE`, `FORCE`, or a method name (object form `{ module, method, options? }` available via config file)",
    )
    .option("-t, --tmp <tmpDir>", "Set temp dir for schema diff")
    .option(
      "--groupByDirective <@directive(field|=fallback)>",
      "Group documentation by directive",
    )
    .option(
      "--only <@directive...>",
      "Only print types with matching directive",
    )
    .option("--skip <@directive...>", "Skip types with matching directive")
    .option(
      "--deprecated <option>",
      "Option for printing deprecated entities: `default`, `group` or `skip`",
    )
    .option("--pretty", "Prettify generated files")
    .option("--config", "Print configuration (for debugging)")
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
    .option("--no-telemetry", "Disable anonymous usage telemetry");

  if (typeof customFormatter === "string") {
    command.option(
      "--formatter <formatter>",
      `Set formatter package (default: "${customFormatter}")`,
    );
  }

  command.action(async (cliOptions: CliOptions) => {
    // commander defaults a negatable option to true; only `false` is meaningful
    if (cliOptions.telemetry !== false) {
      delete cliOptions.telemetry;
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
  });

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
