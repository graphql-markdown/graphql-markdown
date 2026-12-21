/**
 * Override flags shared by `graphql-to-doc` and `gqlmd config show`.
 *
 * @module override-options
 */
import { log, LogLevel } from "@graphql-markdown/logger";

import { Option } from "../commander";
import type { Command } from "../commander";

/**
 * Description of the help flag. `-h` is handled separately (it still accepts a
 * deprecated homepage value), so the help line names it explicitly.
 */
const HELP_FLAG_DESCRIPTION = "Display help for command (also -h)" as const;

/**
 * Warning logged when the deprecated `-h <file>` shorthand of `--homepage` is used.
 */
const HOMEPAGE_SHORT_FLAG_DEPRECATION =
  "The -h shorthand for --homepage is deprecated and will be removed in a future version; use --homepage <file> instead. -h will then only show help." as const;

/**
 * Whether the `-h <file>` deprecation warning was already logged, so that it
 * appears once per process.
 */
let homepageShortFlagWarned = false;

/**
 * Builds the hidden `-h [homepage]` option.
 *
 * Bare `-h` shows the command help. `-h <file>` still sets the homepage (deprecated),
 * unless `--homepage` was already given, which wins. The option writes to the
 * `homepage` attribute, so no extra key reaches the configuration.
 *
 * @param command - Command the option is added to.
 * @returns The hidden option.
 */
const getHomepageShortOption = (command: Command): Option => {
  const option = new Option("-h [homepage]")
    .hideHelp()
    .argParser((value: string, previous: unknown): unknown => {
      if (!homepageShortFlagWarned) {
        homepageShortFlagWarned = true;
        log(HOMEPAGE_SHORT_FLAG_DEPRECATION, LogLevel.warn);
      }
      return command.getOptionValueSource("homepage") === "cli"
        ? previous
        : value;
    });
  option.attributeName = (): string => {
    return "homepage";
  };
  return option;
};

/**
 * Adds the flags that override the configuration to a command.
 *
 * @param command - Command to add the flags to.
 * @returns The same command.
 */
export const addOverrideOptions = <T extends Command>(command: T): T => {
  command
    .helpOption("--help", HELP_FLAG_DESCRIPTION)
    .option("-s, --schema <schema>", "Schema location")
    .option("-r, --root <rootPath>", "Root folder for doc generation")
    .option("-b, --base <baseURL>", "Base URL to be used by static generator")
    .option("-l, --link <linkRoot>", "Root for links in documentation")
    .option("--homepage <homepage>", "File location for doc landing page")
    .addOption(getHomepageShortOption(command))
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
    .option("--pretty", "Prettify generated files");
  command.on("option:h", (value: unknown) => {
    if (typeof value !== "string") {
      command.help();
    }
  });
  return command;
};
