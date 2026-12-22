/**
 * Module responsible for generating Markdown sections for GraphQL schema documentation.
 * Handles the printing of section items, metadata, and structured documentation content.
 * @module section
 */

import type {
  GraphQLArgument,
  Maybe,
  MDXString,
  PageSection,
  PrintTypeOptions,
  SectionLevelValue,
} from "@graphql-markdown/types";

import { toString } from "@graphql-markdown/utils";

import {
  isGraphQLFieldType,
  isDeprecated,
  getTypeName,
  isNamedType,
} from "@graphql-markdown/graphql";

import { printDescription } from "./common.ts";
import { printBadges } from "./badge.ts";
import { printChangeBadge } from "./change-badge.ts";
import { printSlotDecorators } from "./decorator.ts";
import {
  hasPrintableDirective,
  printLink,
  printParentLink,
  toLink,
} from "./link.ts";

import { DEPRECATED, MARKDOWN_EOL, MARKDOWN_EOP } from "./const/strings.ts";
import {
  ARGUMENT_SECTION_LEVEL,
  DEFAULT_OPTIONS,
  DEFAULT_SECTION_LEVEL,
  ITEM_SECTION_LEVEL,
  SectionLevels,
} from "./const/options.ts";

/**
 * Prints a permalink for the section header if enabled in the options.
 *
 * The permalink syntax is formatter specific, see `formatMDXPermalink`.
 *
 * @param id - The ID of the section header
 * @param options - Configuration options for printing
 * @returns Formatted permalink string or undefined if not applicable
 */
const printPermalink = (
  id: Maybe<string>,
  options: PrintTypeOptions,
): string | undefined => {
  if (!options.sectionHeaderId || !id) {
    return undefined;
  }

  const format =
    options.formatMDXPermalink ?? DEFAULT_OPTIONS.formatMDXPermalink;

  return format(id, options.meta);
};

/**
 * Prints a single section item with its associated metadata.
 *
 * @param type - The GraphQL type or field to print
 * @param options - Configuration options for printing
 * @returns Formatted MDX string containing the section item
 *
 * @template T - Type of the GraphQL element being printed
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const printSectionItem = <T>(
  type: T,
  options: PrintTypeOptions,
): MDXString | string => {
  const level =
    "level" in options && typeof options.level === "number"
      ? options.level
      : ITEM_SECTION_LEVEL;

  if (!hasPrintableDirective(type, options)) {
    return "";
  }

  const link = toLink(
    type,
    getTypeName(type, toString(type)),
    undefined,
    options,
  );
  const typeNameLink = printLink(link, {
    ...options,
    withAttributes: false,
  });

  const badges = [
    printBadges(type, options),
    // Only fields, input fields and enum values: not arguments, nor named types
    // listed as links (union members, interfaces, implementations).
    options.level === ARGUMENT_SECTION_LEVEL || isNamedType(type)
      ? ""
      : printChangeBadge(type, options),
    ...printSlotDecorators("badges", type, options),
  ]
    .filter(Boolean)
    .join(" ");
  const tags = printSlotDecorators("tags", type, options)
    .filter(Boolean)
    .join(" ");
  const parentTypeLink = printParentLink(type, options);
  const permalink = [
    printPermalink(link.id, options),
    ...printSlotDecorators("permalink", type, options),
  ]
    .filter(Boolean)
    .join(" ");
  const metadata = [
    badges,
    tags,
    permalink,
    ...printSlotDecorators("metadata", type, options),
  ]
    .filter(Boolean)
    .join(" ");
  const title = [
    `${SectionLevels.LEVEL.repeat(level)} ${typeNameLink}${parentTypeLink}`,
    metadata,
  ]
    .filter(Boolean)
    .join(" ") as MDXString;

  const description = printDescription(type, options, "").trim();

  const parts: string[] = [title, description];
  if (isGraphQLFieldType(type)) {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    const args = printSectionItems(type.args as GraphQLArgument[], {
      ...options,
      level: ARGUMENT_SECTION_LEVEL as SectionLevelValue,
      parentType:
        options.parentType === undefined
          ? type.name
          : `${options.parentType}.${type.name}`,
    });
    parts.push(args);
  }

  return parts.filter(Boolean).join(MARKDOWN_EOP);
};

/**
 * Prints an array of section items with consistent formatting.
 *
 * @param values - Single value or array of values to print as section items
 * @param options - Configuration options for printing
 * @returns Formatted MDX string containing all section items
 *
 * @template V - Type of the values being printed
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const printSectionItems = <V>(
  values: V | V[],
  options: PrintTypeOptions,
): MDXString | string => {
  if (!Array.isArray(values) || values.length === 0) {
    return "";
  }

  const level = (
    "level" in options && typeof options.level === "number"
      ? options.level
      : ITEM_SECTION_LEVEL
  ) as SectionLevelValue;

  const items = values
    .filter(Boolean)
    .map((v: V) => {
      return printSectionItem(v, {
        ...options,
        level,
      });
    })
    .filter(Boolean);

  return items.join(MARKDOWN_EOP);
};

/**
 * Prints a complete section with title and content.
 *
 * @param values - Array of values to include in the section
 * @param section - Section title/header
 * @param options - Configuration options for printing
 * @returns Formatted MDX string containing the complete section
 *
 * @template V - Type of the values being printed
 */
export const printSection = <V>(
  values: V[] | readonly V[],
  section: string,
  options: PrintTypeOptions,
): Maybe<PageSection> => {
  if (!Array.isArray(values) || values.length === 0) {
    return undefined;
  }

  const level = (
    "level" in options && typeof options.level === "number"
      ? options.level
      : DEFAULT_SECTION_LEVEL
  ) as SectionLevelValue;

  const [openSection, closeSection] = ((): MDXString[] | string[] => {
    if (
      typeof options.collapsible?.dataOpen === "string" &&
      typeof options.collapsible.dataClose === "string"
    ) {
      return options.formatMDXDetails!(options.collapsible).split(`\r`);
    }
    return ["", ""];
  })();

  const items = printSectionItems(values, {
    ...options,
    collapsible: undefined, // do not propagate collapsible
    level:
      level >= DEFAULT_SECTION_LEVEL && level <= ARGUMENT_SECTION_LEVEL
        ? ((level + 1) as SectionLevelValue)
        : undefined,
  });

  if (items === "") {
    return undefined; // do not print section is no items printed
  }

  // Items carry no trailing newline: start a collapsible's close half on its
  // own line, since some formatters' close half has no leading newline.
  const content = closeSection
    ? `${openSection}${items}${MARKDOWN_EOL}${closeSection}`
    : `${openSection}${items}`;

  return {
    title: section,
    content,
    level,
  };
};

/**
 * Prints a metadata section with special handling for deprecated items.
 *
 * @param type - The parent type containing the metadata
 * @param values - Values to include in the metadata section
 * @param section - Section title/header
 * @param options - Configuration options for printing
 * @returns Formatted MDX string containing the metadata section
 *
 * @template T - Type of the parent element
 * @template V - Type of the values being printed
 */
export const printMetadataSection = <T, V>(
  type: T,
  values: V | V[] | readonly V[],
  section: string,
  options: PrintTypeOptions,
): Maybe<PageSection> => {
  if (
    typeof type !== "object" ||
    type === null ||
    !("name" in type) ||
    !Array.isArray(values) ||
    values.length === 0
  ) {
    return undefined;
  }

  switch (options.deprecated) {
    case "group": {
      const { fields, deprecated } = values.reduce(
        (res, arg) => {
          if (isDeprecated(arg)) {
            res.deprecated.push(arg);
          } else {
            res.fields.push(arg);
          }
          return res;
        },
        { fields: [] as V[], deprecated: [] as V[] },
      );

      const meta = printSection(fields, section, {
        ...options,
        parentType: type.name as string,
      });
      const deprecatedMeta = printSection(deprecated, "", {
        ...options,
        parentType: type.name as string,
        level: 0 as SectionLevelValue,
        collapsible: {
          dataOpen: DEPRECATED,
          dataClose: DEPRECATED,
        },
      });

      const content = [meta?.content, deprecatedMeta?.content]
        .filter((entry): entry is string => {
          return typeof entry === "string";
        })
        .join(MARKDOWN_EOP);

      if (content.trim().length === 0) {
        return undefined;
      }

      const level = (
        "level" in options && typeof options.level === "number"
          ? options.level
          : DEFAULT_SECTION_LEVEL
      ) as SectionLevelValue;

      return {
        title: section,
        content,
        level,
      };
    }

    case "default":
    default:
      return printSection(values, section, {
        ...options,
        parentType: type.name as string,
      });
  }
};
