/**
 * Override flags shared by `graphql-to-doc` and `gqlmd config show`.
 *
 * @module override-options
 */
// @ts-expect-error TS1479
import type { Command } from "commander";

/**
 * Adds the flags that override the configuration to a command.
 *
 * @param command - Command to add the flags to.
 * @returns The same command.
 */
export const addOverrideOptions = <T extends Command>(command: T): T => {
  command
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
    .option("-d, --diff <diffMethod>", "Set diff method")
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
  return command;
};
