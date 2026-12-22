/**
 * The `gqlmd config` command.
 *
 * @module config-command
 */
import { Command, Option } from "../commander";

import type { CliOptions } from "@graphql-markdown/types";

import { addOverrideOptions } from "../config/override-options";
import { DEFAULT_CONFIG_FORMAT } from "../config/format";
import {
  FORMAT_FLAG_DESCRIPTION,
  parseConfigFormat,
  printGraphQLMarkdownConfig,
} from "../config/print";

/**
 * Project used when `--id` is not set.
 */
const DEFAULT_PROJECT_ID = "default" as const;

/**
 * Usage examples appended to the `config show` help.
 */
const CONFIG_SHOW_EXAMPLES = `
Examples:
  $ gqlmd config show
  $ gqlmd config show --format json
  $ gqlmd config show --id <project>
` as const;

/**
 * Builds the error message for a project id that is not declared in the GraphQL Config file.
 *
 * @param id - Requested project id.
 * @param projects - Declared project ids.
 * @returns The error message.
 */
const unknownProjectMessage = (id: string, projects: string[]): string => {
  return `Unknown project "${id}". Known: ${projects.join(", ")}.`;
};

/**
 * Builds the `config` command, with its `show` subcommand.
 *
 * @param projects - Project ids declared in the GraphQL Config file.
 * @param loaded - `false` when the GraphQL Config file could not be loaded: the project check
 *   is then skipped so that the real load error is reported.
 * @returns The command to add to the program.
 */
export const getConfigCommand = (
  projects: string[],
  loaded = true,
): Command => {
  const show = addOverrideOptions(
    new Command("show").description(
      "Print the resolved configuration of a project",
    ),
  )
    .option("--id <id>", "Project id", DEFAULT_PROJECT_ID)
    .addOption(
      new Option("--format <format>", FORMAT_FLAG_DESCRIPTION)
        .argParser(parseConfigFormat)
        .default(DEFAULT_CONFIG_FORMAT),
    )
    .addHelpText("after", CONFIG_SHOW_EXAMPLES);

  show.action(async (opts: CliOptions & { id: string }) => {
    const { id, ...cliOptions } = opts;
    if (loaded && !projects.includes(id)) {
      throw new Error(unknownProjectMessage(id, projects));
    }
    await printGraphQLMarkdownConfig({ id }, cliOptions, undefined, {
      trigger: "cli",
    });
  });

  return new Command("config")
    .description("Inspect the resolved configuration")
    .addCommand(show, { isDefault: true });
};
