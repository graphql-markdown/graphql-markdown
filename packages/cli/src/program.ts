/**
 * Builds and runs the `gqlmd` command-line program.
 *
 * @module program
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Command } from "./commander";
import { ConfigNotFoundError, loadConfig } from "graphql-config";

import type { GraphQLExtensionDeclaration } from "@graphql-markdown/types";

import { getGraphQLMarkdownCli } from ".";
import { getChangelogCommand } from "./commands/changelog";
import { getConfigCommand } from "./commands/config";
import { getTelemetryCommand } from "./commands/telemetry";

/**
 * Name of the GraphQL Markdown extension for graphql-config
 */
export const EXTENSION_NAME = "graphql-markdown" as const;

const graphQLConfigExtension: GraphQLExtensionDeclaration = (): {
  name: string;
} => {
  return { name: EXTENSION_NAME };
};

const DEFAULT_PROJECT = "default" as const;

/**
 * Message printed when a command needs a GraphQL Config file that does not exist.
 */
const MISSING_CONFIG_MESSAGE =
  "No GraphQL Config file found. Create one (e.g. .graphqlrc.yml) with a `graphql-markdown` extension, see https://graphql-markdown.dev/docs/settings" as const;

/**
 * Reads the CLI package version from its package.json (one level above `src` and `dist`).
 */
const getCliVersion = (): string => {
  const pkg = JSON.parse(
    readFileSync(join(__dirname, "..", "package.json"), "utf8"),
  ) as { version: string };
  return pkg.version;
};

/**
 * Projects declared in the GraphQL Config file.
 */
interface LoadedProjects {
  /** Project ids, or the default project when the config could not be loaded. */
  projects: string[];
  /** `false` when the GraphQL Config file is missing or broken. */
  loaded: boolean;
}

/**
 * Lists the projects declared in the GraphQL Config file.
 * Falls back to the default project when no config file exists, so that
 * `--help` and `--version` keep working; commands then report the missing config.
 */
const getProjects = async (): Promise<LoadedProjects> => {
  try {
    const config = await loadConfig({
      extensions: [graphQLConfigExtension],
      throwOnMissing: true,
      throwOnEmpty: true,
    });
    return {
      projects: config?.projects
        ? Object.keys(config.projects)
        : [DEFAULT_PROJECT],
      loaded: true,
    };
  } catch {
    // Do not block --help/--version on a broken config; real commands still
    // surface the underlying error when they load the configuration.
    return { projects: [DEFAULT_PROJECT], loaded: false };
  }
};

/**
 * Builds the root command with one `graphql-to-doc` command per project.
 */
const buildProgram = async (): Promise<Command> => {
  const program = new Command();
  program.name("gqlmd").version(getCliVersion());

  const { projects, loaded } = await getProjects();
  for (const project of projects) {
    program.addCommand(
      getGraphQLMarkdownCli({ id: project }, undefined, undefined, {
        trigger: "cli",
      }),
    );
    program.addCommand(
      getChangelogCommand({ id: project }, { trigger: "cli" }),
    );
  }
  program.addCommand(getConfigCommand(projects, loaded));
  program.addCommand(getTelemetryCommand());
  return program;
};

/**
 * Message printed for an error that stops the CLI.
 */
const errorMessage = (error: unknown): string => {
  if (error instanceof ConfigNotFoundError) {
    return MISSING_CONFIG_MESSAGE;
  }
  return error instanceof Error ? error.message : String(error);
};

/**
 * Runs the CLI. Errors are printed without stack trace and set exit code 1.
 */
export const run = async (argv: string[]): Promise<void> => {
  try {
    const program = await buildProgram();
    await program.parseAsync(argv);
  } catch (error: unknown) {
    process.stderr.write(`Error: ${errorMessage(error)}\n`);
    process.exitCode = 1;
  }
};
