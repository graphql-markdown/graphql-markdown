/**
 * GraphQL Schema Printer Module
 *
 * This module provides functionality for printing GraphQL schema types into Markdown documentation.
 * It includes utilities for handling various GraphQL types, custom directives, and formatting options.
 *
 * @module printer
 * @packageDocumentation
 */

import type {
  Badge,
  ConfigPrintTypeOptions,
  Formatter,
  GraphQLSchema,
  IPrinter,
  Maybe,
  MDXString,
  PageSection,
  PageSections,
  PrinterEventEmitter,
  PrinterInitOptions,
  PrintTypeOptions,
  TypeHierarchyObjectType,
  TypeHierarchyValueType,
} from "@graphql-markdown/types";

/**
 * Print type event constants.
 * Duplicated here to avoid circular dependency with \@graphql-markdown/core.
 * These must match the values in core/src/events/print-type-events.ts
 */
const PrintTypeEvents = {
  BEFORE_PRINT_CODE: "print:beforePrintCode",
  AFTER_PRINT_CODE: "print:afterPrintCode",
  BEFORE_PRINT_TYPE: "print:beforePrintType",
  AFTER_PRINT_TYPE: "print:afterPrintType",
  BEFORE_COMPOSE_PAGE_TYPE: "print:beforeComposePageType",
} as const;

const TYPE_PAGE_HEADER_ORDER = [
  "header",
  "metatags",
  "mdxDeclaration",
  "title",
] as const;

const TYPE_PAGE_SECTION_ORDER = [
  "tags",
  "description",
  "code",
  "metadata",
  "example",
  "relations",
] as const;

type TypePageContentSection = (typeof TYPE_PAGE_SECTION_ORDER)[number];

type TypePageHeaderSection = (typeof TYPE_PAGE_HEADER_ORDER)[number];

import {
  getTypeName,
  isDirectiveType,
  isEnumType,
  isInputType,
  isInterfaceType,
  isObjectType,
  isOperation,
  isScalarType,
  isUnionType,
} from "@graphql-markdown/graphql";
import { normalizeMarkdownWhitespace, pathUrl } from "@graphql-markdown/utils";

import { printRelations } from "./relation.ts";
import { printBadge } from "./badge.ts";
import { printChangeBadge } from "./change-badge.ts";
import { printDescription } from "./common.ts";
import {
  getDecoratorsOrder,
  getExampleSectionDefinition,
  printDecorator,
  printDecorators,
  printSlotDecorators,
} from "./decorator.ts";
import { printFrontMatter } from "./frontmatter.ts";
import {
  printCodeDirective,
  printCodeEnum,
  printCodeInput,
  printCodeInterface,
  printCodeObject,
  printCodeOperation,
  printCodeScalar,
  printCodeUnion,
  printDirectiveMetadata,
  printEnumMetadata,
  printInputMetadata,
  printInterfaceMetadata,
  printObjectMetadata,
  printOperationMetadata,
  printScalarMetadata,
  printUnionMetadata,
} from "./graphql/index.ts";
import { hasPrintableDirective } from "./link.ts";

import { MARKDOWN_EOL, MARKDOWN_EOP, printCodeBlock } from "./const/strings.ts";
import { createDefaultFormatter } from "./formatter.ts";
import {
  DEFAULT_OPTIONS,
  DEFAULT_SECTION_LEVEL,
  PRINT_TYPE_DEFAULT_OPTIONS,
  SectionLevels,
} from "./const/options.ts";
import {
  PrintCodeEvent,
  PrintTypeEvent,
  BeforeComposePageTypeEvent,
} from "./events.ts";

/**
 * Default initialization options for the Printer class.
 * @internal
 */
const DEFAULT_INIT_OPTIONS = {
  groups: undefined,
  sectionHeaderId: true,
};

/**
 * Normalizes the configured hierarchy option into the canonical object form.
 *
 * Supported string presets are:
 * - `"entity"`: entity-centric hierarchy grouping.
 * - `"flat"`: no hierarchy grouping (flat output structure).
 * - `"api"`: API-oriented hierarchy grouping.
 *
 * If `hierarchy` is already an object, it is returned as-is. If it is missing
 * or not one of the supported string presets, `undefined` is returned.
 *
 * @param hierarchy - Hierarchy configuration from print type options.
 * @returns The normalized hierarchy object, or `undefined` when not applicable.
 */
const normalizeHierarchy = (
  hierarchy?: Maybe<ConfigPrintTypeOptions["hierarchy"]>,
): TypeHierarchyObjectType | undefined => {
  if (!hierarchy) {
    return undefined;
  }

  if (typeof hierarchy !== "string") {
    return hierarchy;
  }

  switch (hierarchy.toLowerCase() as TypeHierarchyValueType) {
    case "entity":
      return { entity: {} };
    case "flat":
      return { flat: {} };
    case "api":
      return { api: {} };
    default:
      return undefined;
  }
};

/**
 * Resolves the directive filters, defaulting to empty lists.
 * @internal
 */
const resolveDirectiveFilters = (
  onlyDocDirectives: PrinterInitOptions["onlyDocDirectives"],
  skipDocDirectives: PrinterInitOptions["skipDocDirectives"],
): Pick<PrintTypeOptions, "onlyDocDirectives" | "skipDocDirectives"> => {
  return {
    onlyDocDirectives: onlyDocDirectives ?? [],
    skipDocDirectives: skipDocDirectives ?? [],
  };
};

/**
 * Resolves the example section, only objects being valid definitions.
 * @internal
 */
const resolveExampleSection = (
  printTypeOptions: PrinterInitOptions["printTypeOptions"],
): PrintTypeOptions["exampleSection"] => {
  return typeof printTypeOptions?.exampleSection === "object"
    ? printTypeOptions.exampleSection
    : undefined;
};

/**
 * Resolves the deprecation option, falling back to the legacy top-level
 * `deprecated` option, then to the default.
 * @internal
 */
const resolveDeprecated = (
  printTypeOptions: PrinterInitOptions["printTypeOptions"],
  deprecated: PrinterInitOptions["deprecated"],
): PrintTypeOptions["deprecated"] => {
  return (
    printTypeOptions?.deprecated ??
    deprecated ??
    PRINT_TYPE_DEFAULT_OPTIONS.deprecated
  );
};

/**
 * Resolves the options driven by `printTypeOptions`, falling back to defaults.
 * @internal
 */
const resolvePrintTypeOptions = (
  printTypeOptions: PrinterInitOptions["printTypeOptions"],
  deprecated: PrinterInitOptions["deprecated"],
): Pick<
  PrintTypeOptions,
  | "deprecated"
  | "exampleSection"
  | "hierarchy"
  | "parentTypePrefix"
  | "typeBadges"
> => {
  return {
    exampleSection: resolveExampleSection(printTypeOptions),
    parentTypePrefix:
      printTypeOptions?.parentTypePrefix ??
      PRINT_TYPE_DEFAULT_OPTIONS.parentTypePrefix,
    deprecated: resolveDeprecated(printTypeOptions, deprecated),
    typeBadges:
      printTypeOptions?.typeBadges ?? PRINT_TYPE_DEFAULT_OPTIONS.typeBadges,
    hierarchy:
      normalizeHierarchy(printTypeOptions?.hierarchy) ??
      PRINT_TYPE_DEFAULT_OPTIONS.hierarchy,
  };
};

/**
 * The Printer class implements the core functionality for generating Markdown documentation
 * from GraphQL schema types.
 *
 * @remarks
 * This class provides static methods for rendering different components of the documentation:
 * - Headers and frontmatter
 * - Type descriptions and code blocks
 * - Custom directives and metadata
 * - Examples and relations
 *
 * @example
 * ```typescript
 * const printer = new Printer();
 * await printer.init(schema, '/docs', 'graphql', options);
 * const docs = printer.printType('Query', queryType);
 * ```
 */
export class Printer implements IPrinter {
  /**
   * Prints type descriptions
   */
  static readonly printDescription: typeof printDescription = printDescription;

  /**
   * Prints predicate-driven decorators
   */
  static readonly printDecorators: typeof printDecorators = printDecorators;

  private static _eventEmitter: Maybe<PrinterEventEmitter>;

  private static _options: Readonly<Maybe<PrintTypeOptions>>;

  private static _mdxDeclaration: Readonly<Maybe<string>>;

  /**
   * Global printer configuration options
   */
  static get options(): Readonly<Maybe<PrintTypeOptions>> {
    return Printer._options;
  }

  /**
   * Optional event emitter for print events.
   * When set, the printer will emit events before/after printCode and printType,
   * allowing external code to intercept and modify the output.
   */
  static get eventEmitter(): Maybe<PrinterEventEmitter> {
    return Printer._eventEmitter;
  }

  /**
   * Prints mdx modules import declaration
   */
  static get mdxDeclaration(): Readonly<Maybe<string>> {
    return Printer._mdxDeclaration;
  }

  static set options(options: Readonly<Maybe<PrintTypeOptions>>) {
    Printer._options = options;
  }

  static set eventEmitter(eventEmitter: Maybe<PrinterEventEmitter>) {
    Printer._eventEmitter = eventEmitter;
  }

  static set mdxDeclaration(mdxDeclaration: Readonly<Maybe<string>>) {
    Printer._mdxDeclaration = mdxDeclaration;
  }

  /**
   * Initializes the printer with the given schema and configuration.
   *
   * @param schema - GraphQL schema to generate documentation for
   * @param baseURL - Base URL path for documentation, e.g. '/docs'
   * @param linkRoot - Root path for generating links between types
   * @param options - Configuration options for the printer
   * @param formatter - Optional formatter functions for customizing output format
   * @param mdxDeclaration - Optional MDX import declaration
   * @param eventEmitter - Optional event emitter for print events interception
   */
  static async init(
    schema: Maybe<GraphQLSchema>,
    baseURL: Maybe<string> = "schema",
    linkRoot: Maybe<string> = "/",
    {
      changeBadges,
      decorators,
      deprecated,
      groups,
      meta,
      metatags,
      onlyDocDirectives,
      printTypeOptions,
      skipDocDirectives,
      sectionHeaderId,
    }: PrinterInitOptions = DEFAULT_INIT_OPTIONS,
    formatter?: Partial<Formatter>,
    mdxDeclaration?: Maybe<string>,
    eventEmitter?: Maybe<PrinterEventEmitter>,
  ): Promise<void> {
    // Always update eventEmitter regardless of initialization state
    Printer.eventEmitter = eventEmitter ?? null;

    Printer.options = {
      ...DEFAULT_OPTIONS,
      basePath: pathUrl.join(linkRoot ?? "", baseURL ?? ""),
      changeBadges,
      decorators,
      groups,
      schema,
      sectionHeaderId: sectionHeaderId ?? DEFAULT_OPTIONS.sectionHeaderId,
      metatags: metatags ?? [],
      meta: meta,
      ...resolveDirectiveFilters(onlyDocDirectives, skipDocDirectives),
      ...resolvePrintTypeOptions(printTypeOptions, deprecated),
      // Merge formatter functions: default formatter with any overrides
      ...createDefaultFormatter(),
      ...formatter,
    };

    Printer.mdxDeclaration = mdxDeclaration ?? "";
  }

  /**
   * Prints the header section of a type documentation
   *
   * @param id - Unique identifier for the type
   * @param title - Display title for the type
   * @param options - Printer configuration options
   * @returns Formatted header string with optional frontmatter
   */
  static readonly printHeader = (
    id: string,
    title: string,
    options: PrintTypeOptions,
  ): string => {
    if (options.frontMatter === false) {
      // the formatter page title, if any, is printed by `printTitle`
      return options.formatMDXTitle ? "" : `# ${title}${MARKDOWN_EOP}`;
    }

    const fmOptions = options.frontMatter ?? DEFAULT_OPTIONS.frontMatter;

    return printFrontMatter(title, { ...fmOptions, id }, options);
  };

  /**
   * Prints the visible page title, using the formatter `formatMDXTitle`.
   *
   * Independent of the frontmatter: frameworks that render the frontmatter
   * `title` themselves provide no `formatMDXTitle`, and nothing is printed.
   *
   * @param title - Display title for the type
   * @param options - Printer configuration options
   * @returns Formatted page title, or an empty string
   */
  static readonly printTitle = (
    title: string,
    options: PrintTypeOptions,
  ): string => {
    return options.formatMDXTitle?.(title) ?? "";
  };

  /**
   * Prints the GraphQL type definition as code block
   *
   * @param type - GraphQL type to print
   * @param options - Printer configuration options
   * @returns Formatted code block string with type definition
   */
  static readonly printCode = (
    type: unknown,
    options: PrintTypeOptions,
  ): string => {
    let code: string;

    switch (true) {
      case isOperation(type):
        code = printCodeOperation(type, options);
        break;
      case isEnumType(type):
        code = printCodeEnum(type, options);
        break;
      case isUnionType(type):
        code = printCodeUnion(type, options);
        break;
      case isInterfaceType(type):
        code = printCodeInterface(type, options);
        break;
      case isObjectType(type):
        code = printCodeObject(type, options);
        break;
      case isInputType(type):
        code = printCodeInput(type, options);
        break;
      case isScalarType(type):
        code = printCodeScalar(type, options);
        break;
      case isDirectiveType(type):
        code = printCodeDirective(type, options);
        break;
      default:
        code = `"${getTypeName(type)}" not supported`;
    }

    return printCodeBlock(code.trim());
  };

  /**
   * Formats a single badge into MDX string format
   *
   * @param badge - Badge object containing text and optional classname
   * @param options - Printer configuration options
   * @returns Formatted MDX string, using the configured formatter's
   * `formatMDXBadge` when set and falling back to the default formatter
   * otherwise
   */
  static readonly printBadge = (
    badge: Badge,
    options: PrintTypeOptions,
  ): MDXString => {
    return printBadge(badge, options);
  };

  /**
   * Prints the GraphQL type definition as code block with event emission support.
   *
   * @param type - GraphQL type to print
   * @param typeName - Name of the type being printed
   * @param options - Printer configuration options
   * @returns Promise resolving to formatted code block string with type definition
   *
   * @remarks
   * This async version emits events before and after code generation:
   * - `print:beforePrintCode` - Emitted before generating code (can modify inputs or prevent default)
   * - `print:afterPrintCode` - Emitted after generating code (can modify output)
   *
   * Event handlers can:
   * - Modify `event.data.options` in BEFORE to affect code generation
   * - Call `event.preventDefault()` in BEFORE to skip default generation and provide custom output
   * - Modify `event.output` in AFTER to change the final result
   */
  static readonly printCodeAsync = async (
    type: unknown,
    typeName: string,
    options: PrintTypeOptions,
  ): Promise<string> => {
    // If no event emitter, just run sync method
    if (!Printer.eventEmitter) {
      return Printer.printCode(type, options);
    }

    // Create mutable event data - handlers can modify options
    const eventData = { type, typeName, options: { ...options } };

    // Emit BEFORE event - handlers can modify inputs or prevent default
    const beforeEvent = new PrintCodeEvent(eventData, "");
    await Printer.eventEmitter.emitAsync(
      PrintTypeEvents.BEFORE_PRINT_CODE,
      beforeEvent,
    );

    // If prevented, handlers should have set the output they want
    if (beforeEvent.defaultPrevented) {
      return beforeEvent.output;
    }

    // Generate code using the (potentially modified) options from event data
    const output = Printer.printCode(type, eventData.options);

    // Emit AFTER event - handlers can modify the output
    const afterEvent = new PrintCodeEvent(eventData, output);
    await Printer.eventEmitter.emitAsync(
      PrintTypeEvents.AFTER_PRINT_CODE,
      afterEvent,
    );

    return afterEvent.output;
  };

  /**
   * Prints example usage of the type if available
   *
   * @param type - GraphQL type to generate example for
   * @param options - Printer configuration options
   * @returns Example page section or undefined when no example is available
   */
  static readonly printExample = (
    type: unknown,
    options: PrintTypeOptions,
  ): Maybe<PageSection> => {
    return printDecorator(type, getExampleSectionDefinition(), options);
  };

  /**
   * Prints metadata information for a GraphQL type
   *
   * @param type - GraphQL type to print metadata for
   * @param options - Printer configuration options
   * @returns Metadata section (or section list) for supported types, otherwise undefined
   */
  static readonly printTypeMetadata = (
    type: unknown,
    options: PrintTypeOptions,
  ): Maybe<PageSection | PageSection[]> => {
    switch (true) {
      case isScalarType(type):
        return printScalarMetadata(type, options);
      case isEnumType(type):
        return printEnumMetadata(type, options);
      case isUnionType(type):
        return printUnionMetadata(type, options);
      case isObjectType(type):
        return printObjectMetadata(type, options);
      case isInterfaceType(type):
        return printInterfaceMetadata(type, options);
      case isInputType(type):
        return printInputMetadata(type, options);
      case isDirectiveType(type):
        return printDirectiveMetadata(type, options);
      case isOperation(type):
        return printOperationMetadata(type, options);
      default:
        return undefined;
    }
  };

  /**
   * Prints related type information
   *
   * @param type - GraphQL type to find relations for
   * @param options - Printer configuration options
   * @returns Formatted relations section as MDX or plain string
   */
  static readonly printRelations = (
    type: unknown,
    options: PrintTypeOptions,
  ): MDXString | string => {
    return printRelations(type, options);
  };

  /**
   * Prints HTML meta tags for the documentation
   *
   * @param _type - GraphQL type (unused)
   * @param options - Printer configuration options containing metatags
   * @returns Formatted HTML meta tags string
   */
  static readonly printMetaTags = (
    _type: unknown,
    { metatags }: PrintTypeOptions,
  ): MDXString | string => {
    if (!metatags || metatags.length < 1) {
      return "";
    }

    const meta = metatags.map((tag) => {
      const props = Object.entries(tag).map(([name, value]) => {
        return `${name}="${value}"`;
      });

      return `<meta ${props.join(" ")} />`;
    });

    return ["<head>", ...meta, "</head>"].join(MARKDOWN_EOL);
  };

  /**
   * Main method to print complete documentation for a GraphQL type
   *
   * @param name - Name identifier for the type
   * @param type - GraphQL type to generate documentation for
   * @param options - Optional printer configuration options
   * @returns Complete documentation as MDX string or undefined if type should be skipped
   *
   * @example
   * ```typescript
   * const doc = await Printer.printType('User', UserType, {
   *   frontMatter: true
   * });
   * ```
   *
   * @remarks
   * The method combines multiple sections:
   * - Header with frontmatter
   * - Meta tags
   * - Description
   * - Code definition
   * - Custom directives
   * - Type metadata
   * - Example usage
   * - Related types
   *
   * When an event emitter is configured, emits events:
   * - `print:beforePrintType` - Before generating documentation
   * - `print:beforeComposePageType` - Before composing section order and final page output
   * - `print:afterPrintType` - After generating documentation (output can be modified)
   */
  static readonly printType = async (
    name: Maybe<string>,
    type: unknown,
    options?: Maybe<Partial<PrintTypeOptions>>,
  ): Promise<Maybe<MDXString>> => {
    const printTypeOptions: PrintTypeOptions = {
      ...DEFAULT_OPTIONS,
      ...Printer.options,
      ...options,
    };

    if (!name || !hasPrintableDirective(type, printTypeOptions)) {
      return undefined;
    }

    // Create event data for potential before event
    const eventData = { type, name, options: printTypeOptions };

    // Emit BEFORE_PRINT_TYPE event if emitter is configured
    if (Printer.eventEmitter) {
      const beforeEvent = new PrintTypeEvent(eventData, undefined);
      await Printer.eventEmitter.emitAsync(
        PrintTypeEvents.BEFORE_PRINT_TYPE,
        beforeEvent,
      );

      // If prevented, return the output set by handlers (or undefined)
      if (beforeEvent.defaultPrevented) {
        return beforeEvent.output;
      }
    }

    const header = Printer.printHeader(
      name,
      getTypeName(type),
      printTypeOptions,
    );
    const metatags = Printer.printMetaTags(type, printTypeOptions);

    const description = Printer.printDescription(type, printTypeOptions);

    // Generate all sections unconditionally so that BEFORE_COMPOSE_PAGE_TYPE hooks
    // can add, remove, or reorder them at will.
    // See: https://github.com/graphql-markdown/graphql-markdown/issues/2954
    const code = await Printer.printCodeAsync(type, name, printTypeOptions);

    const tags = [
      printChangeBadge(type, printTypeOptions),
      ...printSlotDecorators("tags", type, printTypeOptions),
    ]
      .filter(Boolean)
      .join(" ");
    const metadata = Printer.printTypeMetadata(type, printTypeOptions);
    const relations = Printer.printRelations(type, printTypeOptions);
    const example = Printer.printExample(type, printTypeOptions);

    // Create sections map for composition events. The built-in "Directives"
    // section reaches this map via the `...Printer.printDecorators(...)`
    // spread below, not a dedicated field here.
    const sections: PageSections = {
      header: { content: header },
      metatags: { content: metatags },
      mdxDeclaration: { content: Printer.mdxDeclaration ?? "" },
      tags: Printer.normalizePageSection(tags),
      description: Printer.normalizePageSection(description),
      code: Printer.normalizePageSection(code),
      metadata: Printer.normalizePageSection(metadata),
      example: Printer.normalizePageSection(example),
      relations: Printer.normalizePageSection(relations),
      ...Printer.printDecorators(type, printTypeOptions),
    };

    // The visible page title follows the header sections (frontmatter,
    // metatags and MDX imports), whatever the frontmatter option.
    sections.title = {
      content: Printer.printTitle(getTypeName(type), printTypeOptions),
    };

    let sectionOrder: (keyof PageSections)[] = getDecoratorsOrder(
      TYPE_PAGE_SECTION_ORDER,
      printTypeOptions,
    );

    // Emit BEFORE_COMPOSE_PAGE_TYPE event if emitter is configured
    if (Printer.eventEmitter) {
      const beforeComposeEvent = new BeforeComposePageTypeEvent(
        { type, name, options: printTypeOptions, sections },
        sectionOrder,
      );
      await Printer.eventEmitter.emitAsync(
        PrintTypeEvents.BEFORE_COMPOSE_PAGE_TYPE,
        beforeComposeEvent,
      );
      sectionOrder = Printer.sanitizeTypePageSectionOrder(
        beforeComposeEvent.output,
        sections,
      );
    }

    // Compose output based on section order
    const pageSections: (keyof PageSections)[] = [
      ...TYPE_PAGE_HEADER_ORDER,
      ...sectionOrder,
    ];
    let output = pageSections
      .map((key) => {
        return Printer.renderPageSection(sections[key]);
      })
      .filter((section) => {
        return section.length > 0;
      })
      .join(MARKDOWN_EOP)
      .trim() as MDXString;
    output = normalizeMarkdownWhitespace(output) as MDXString;

    // Emit AFTER_PRINT_TYPE event if emitter is configured
    if (Printer.eventEmitter) {
      const afterEvent = new PrintTypeEvent(eventData, output);
      await Printer.eventEmitter.emitAsync(
        PrintTypeEvents.AFTER_PRINT_TYPE,
        afterEvent,
      );
      output = afterEvent.output ?? output;
    }

    return output;
  };

  /**
   * Renders a page section into markdown text.
   *
   * Accepts a nullable section-like value and safely normalizes it into a string.
   * If the section has a valid `title`, a markdown heading is prefixed using the
   * provided `level` (defaulting to 3). If no valid title exists, only content is returned.
   *
   * Content can be a string, a nested section object, or an array of nested entries.
   * Nested content is rendered recursively by calling `renderPageSection` for each child.
   * Invalid, unsupported, or effectively empty inputs return an empty string.
   *
   * @param section - A nullable page section value to render. Supports nested structures.
   * @returns The rendered markdown for the section, or an empty string when nothing renderable exists.
   */
  private static readonly renderPageSection = (
    section: Maybe<PageSections[keyof PageSections]>,
  ): string => {
    if (!Printer.isRenderablePageSection(section)) {
      return "";
    }

    const content = Printer.renderPageSectionContent(section.content);
    const hasContent = content.trim().length > 0;

    if (typeof section.title !== "string" || section.title.trim() === "") {
      return hasContent ? content : "";
    }

    const level = Math.max(1, section.level ?? DEFAULT_SECTION_LEVEL);
    const heading = `${SectionLevels.LEVEL.repeat(level)} ${section.title}`;

    return hasContent ? `${heading}${MARKDOWN_EOP}${content}` : heading;
  };

  /**
   * Type guard for values `renderPageSection` can render: a non-array object
   * with a `content` or a `title` property.
   */
  private static readonly isRenderablePageSection = (
    section: unknown,
  ): section is PageSection => {
    return (
      typeof section === "object" &&
      section !== null &&
      !Array.isArray(section) &&
      ("content" in section || "title" in section)
    );
  };

  /**
   * Renders the content of a page section: a string as-is, a nested section
   * recursively, and an array of nested sections joined by one blank line.
   */
  private static readonly renderPageSectionContent = (
    content: PageSection["content"],
  ): string => {
    if (!content) {
      return "";
    }

    if (typeof content === "string") {
      return content;
    }

    if (!Array.isArray(content)) {
      return Printer.renderPageSection(content);
    }

    return content
      .map((entry) => {
        return Printer.renderPageSection(entry);
      })
      .filter((entry) => {
        return entry.length > 0;
      })
      .join(MARKDOWN_EOP);
  };

  /**
   * Runtime type guard for built-in type page content section keys.
   *
   * A value qualifies as a valid content section when it is a string key
   * included in `TYPE_PAGE_SECTION_ORDER` (that is, one of the built-in
   * content sections used when rendering type pages).
   */
  private static readonly isTypePageContentSection = (
    section: unknown,
  ): section is TypePageContentSection => {
    return (
      typeof section === "string" &&
      (TYPE_PAGE_SECTION_ORDER as readonly string[]).includes(section)
    );
  };

  /**
   * Runtime type guard for header-only type page section keys.
   *
   * A value is considered a valid header section when it is a string and
   * matches one of the built-in header keys defined in `TYPE_PAGE_HEADER_ORDER`.
   * Returning `true` narrows `section` to `TypePageHeaderSection`.
   */
  private static readonly isTypePageHeaderSection = (
    section: unknown,
  ): section is TypePageHeaderSection => {
    return (
      typeof section === "string" &&
      (TYPE_PAGE_HEADER_ORDER as readonly string[]).includes(section)
    );
  };

  /**
   * Normalizes event-driven section order, allowing built-in section keys and
   * any custom keys that were added to the sections map by an event handler.
   * Keys that are neither built-in nor present in the sections map are dropped.
   */
  private static readonly sanitizeTypePageSectionOrder = (
    sectionOrder: Maybe<(keyof PageSections)[]>,
    sections: PageSections,
  ): string[] => {
    if (!Array.isArray(sectionOrder)) {
      return [];
    }

    return sectionOrder.filter((section): section is string => {
      return (
        typeof section === "string" &&
        !Printer.isTypePageHeaderSection(section) &&
        (Printer.isTypePageContentSection(section) ||
          Object.hasOwn(sections, section))
      );
    });
  };

  /**
   * Normalizes mixed section value shapes to the internal PageSection format.
   */
  private static readonly normalizePageSection = (
    section: Maybe<unknown>,
  ): PageSection | undefined => {
    if (!section) {
      return undefined;
    }

    if (typeof section === "string" || Array.isArray(section)) {
      return { content: section };
    }

    return section;
  };
}
