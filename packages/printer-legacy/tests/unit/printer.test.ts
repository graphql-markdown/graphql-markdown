import { posix } from "node:path";

import {
  GraphQLDirective,
  GraphQLEnumType,
  GraphQLID,
  GraphQLInputObjectType,
  GraphQLInterfaceType,
  GraphQLObjectType,
  GraphQLScalarType,
  GraphQLUnionType,
  GraphQLSchema,
  GraphQLString,
} from "graphql/type";

import type {
  Maybe,
  MDXString,
  PageSections,
  PrintTypeOptions,
} from "@graphql-markdown/types";

vi.mock("@graphql-markdown/utils", async (importOriginal) => {
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    escapeMDX: vi.fn(),
    formatFrontMatterObject: vi.fn(),
    isEmpty: vi.fn(),
    pathUrl: { join: posix.join },
    slugify: vi.fn(),
  };
});
import * as Utils from "@graphql-markdown/utils";

vi.mock("@graphql-markdown/graphql", () => {
  return {
    always: vi.fn(() => {
      return (): boolean => {
        return true;
      };
    }),
    and: vi.fn(
      (...predicates: ((type: unknown, options: unknown) => boolean)[]) => {
        return (type: unknown, options: unknown): boolean => {
          return predicates.every((predicate) => {
            return predicate(type, options);
          });
        };
      },
    ),
    getConstDirectiveMap: vi.fn(),
    getDirectiveFromSchema: vi.fn(() => {
      return undefined;
    }),
    getSchemaEntity: vi.fn(),
    getTypeName: vi.fn(),
    GraphQLSchema: class {},
    hasDirective: vi.fn(),
    hasDirectiveNamed: vi.fn(() => {
      return (): boolean => {
        return false;
      };
    }),
    instanceOf: vi.fn(() => {
      return false;
    }),
    isDirectiveType: vi.fn(),
    isEntity: vi.fn(),
    isEnumType: vi.fn(),
    isInputType: vi.fn(),
    isInterfaceType: vi.fn(),
    isObjectType: vi.fn(),
    isOperation: vi.fn(),
    isScalarType: vi.fn(),
    isUnionType: vi.fn(),
  };
});
import * as GraphQL from "@graphql-markdown/graphql";

vi.mock("../../src/graphql");
import * as GraphQLPrinter from "../../src/graphql";

vi.mock("../../src/badge");
import * as BadgePrinter from "../../src/badge";

// Partial mock: `printExample` is stubbed per test, while
// `getExampleSectionDefinition` stays real so the example section is still built
// through the shared custom section machinery.
vi.mock("../../src/example", async (importOriginal) => {
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    printExample: vi.fn(),
  };
});
import * as ExamplePrinter from "../../src/example";

import * as Link from "../../src/link";

import { Printer } from "../../src/printer";
import { DEFAULT_OPTIONS, TypeHierarchy } from "../../src/const/options";

describe("Printer", () => {
  enum TypeGuard {
    DIRECTIVE = "isDirectiveType",
    ENUM = "isEnumType",
    INPUT = "isInputType",
    INTERFACE = "isInterfaceType",
    OBJECT = "isObjectType",
    SCALAR = "isScalarType",
    UNION = "isUnionType",
    OPERATION = "isOperation",
  }

  const types = [
    {
      name: "Directive",
      type: new GraphQLDirective({
        name: "TestDirective",
        locations: [],
      }),
      guard: TypeGuard.DIRECTIVE,
      printCode: "printCodeDirective",
      printMeta: "printDirectiveMetadata",
    },
    {
      name: "Enum",
      type: new GraphQLEnumType({
        name: "TestEnum",
        values: {},
      }),
      guard: TypeGuard.ENUM,
      printCode: "printCodeEnum",
      printMeta: "printEnumMetadata",
    },
    {
      name: "Input",
      type: new GraphQLInputObjectType({
        name: "TestInput",
        fields: {},
      }),
      guard: TypeGuard.INPUT,
      printCode: "printCodeInput",
      printMeta: "printInputMetadata",
    },
    {
      name: "Interface",
      type: new GraphQLInterfaceType({
        name: "TestInterface",
        fields: {},
      }),
      guard: TypeGuard.INTERFACE,
      printCode: "printCodeInterface",
      printMeta: "printInterfaceMetadata",
    },
    {
      name: "Object",
      type: new GraphQLObjectType({
        name: "TestObject",
        fields: {},
      }),
      guard: TypeGuard.OBJECT,
      printCode: "printCodeObject",
      printMeta: "printObjectMetadata",
    },
    {
      name: "Scalar",
      type: new GraphQLScalarType({
        name: "TestScalar",
      }),
      guard: TypeGuard.SCALAR,
      printCode: "printCodeScalar",
      printMeta: "printScalarMetadata",
    },
    {
      name: "Union",
      type: new GraphQLUnionType({
        name: "TestUnion",
        types: [],
      }),
      guard: TypeGuard.UNION,
      printCode: "printCodeUnion",
      printMeta: "printUnionMetadata",
    },
    {
      name: "Operation",
      type: {
        name: "TestQuery",
        type: GraphQLID,
        args: [],
      },
      guard: TypeGuard.OPERATION,
      printCode: "printCodeOperation",
      printMeta: "printOperationMetadata",
    },
  ] as const;

  beforeEach(() => {
    Printer.options = undefined;
    vi.spyOn(GraphQL, "getTypeName").mockImplementation((value: unknown) => {
      return value as string;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  describe("init()", () => {
    test("sets Printer instance with default options", async () => {
      expect.hasAssertions();

      expect(Printer.options).toBeUndefined();

      await Printer.init(undefined, undefined, undefined, undefined, undefined);

      expect(Printer.options).toMatchInlineSnapshot(`
        {
          "basePath": "/schema",
          "changeBadges": undefined,
          "collapsible": undefined,
          "decorators": undefined,
          "deprecated": "default",
          "entity": undefined,
          "exampleSection": undefined,
          "formatMDXAdmonition": [Function],
          "formatMDXBadge": [Function],
          "formatMDXBullet": [Function],
          "formatMDXDetails": [Function],
          "formatMDXFrontmatter": [Function],
          "formatMDXLink": [Function],
          "formatMDXNameEntity": [Function],
          "formatMDXPermalink": [Function],
          "formatMDXSpecifiedByLink": [Function],
          "formatMDXTitle": undefined,
          "frontMatter": {},
          "groups": undefined,
          "hierarchy": {
            "api": {},
          },
          "level": undefined,
          "meta": undefined,
          "metatags": [],
          "onlyDocDirectives": [],
          "operationNamespaceParts": null,
          "parentType": undefined,
          "parentTypePrefix": true,
          "schema": undefined,
          "sectionHeaderId": true,
          "skipDocDirectives": [],
          "typeBadges": true,
          "withAttributes": false,
        }
      `);
    });

    test("replaces existing options on subsequent init calls", async () => {
      expect.hasAssertions();

      await Printer.init(undefined, "first", "/", undefined, {
        formatMDXBadge: () => {
          return "first-badge";
        },
      } as never);
      await Printer.init(undefined, "second", "/", undefined, {
        formatMDXBadge: () => {
          return "second-badge";
        },
      } as never);

      expect(Printer.options?.basePath).toBe("/second");
      expect(Printer.options?.formatMDXBadge?.({ text: "x" } as never)).toBe(
        "second-badge",
      );
    });

    test("override values on init when options is undefined", async () => {
      expect.hasAssertions();

      const testDirective = new GraphQLDirective({
        name: "test",
        locations: [],
      });

      Printer.options = undefined;

      await Printer.init(new GraphQLSchema({}), "test", "/", {
        groups: {},
        printTypeOptions: {
          exampleSection: { directive: "example" },
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
          parentTypePrefix: false,
          typeBadges: false,
        },
        skipDocDirectives: [testDirective],
      });

      expect(Printer.options).toMatchInlineSnapshot(
        { schema: expect.any(GraphQLSchema) },
        `
        {
          "basePath": "/test",
          "changeBadges": undefined,
          "collapsible": undefined,
          "decorators": undefined,
          "deprecated": "default",
          "entity": undefined,
          "exampleSection": {
            "directive": "example",
          },
          "formatMDXAdmonition": [Function],
          "formatMDXBadge": [Function],
          "formatMDXBullet": [Function],
          "formatMDXDetails": [Function],
          "formatMDXFrontmatter": [Function],
          "formatMDXLink": [Function],
          "formatMDXNameEntity": [Function],
          "formatMDXPermalink": [Function],
          "formatMDXSpecifiedByLink": [Function],
          "formatMDXTitle": undefined,
          "frontMatter": {},
          "groups": {},
          "hierarchy": {
            "entity": {},
          },
          "level": undefined,
          "meta": undefined,
          "metatags": [],
          "onlyDocDirectives": [],
          "operationNamespaceParts": null,
          "parentType": undefined,
          "parentTypePrefix": false,
          "schema": Any<GraphQLSchema>,
          "sectionHeaderId": true,
          "skipDocDirectives": [
            "@test",
          ],
          "typeBadges": false,
          "withAttributes": false,
        }
      `,
      );
    });

    test("uses explicit sectionHeaderId option", async () => {
      expect.hasAssertions();

      Printer.options = undefined;

      await Printer.init(undefined, undefined, undefined, {
        sectionHeaderId: false,
      });

      expect(Printer.options!.sectionHeaderId).toBe(false);
    });

    test.each([
      ["entity", { entity: {} }],
      ["flat", { flat: {} }],
      ["api", { api: {} }],
      ["unknown", DEFAULT_OPTIONS.hierarchy],
    ])(
      "normalizes hierarchy value %s during initialization",
      async (hierarchy, expectedHierarchy) => {
        expect.hasAssertions();

        Printer.options = undefined;

        await Printer.init(undefined, undefined, undefined, {
          printTypeOptions: {
            hierarchy: hierarchy as "api",
          },
        });

        expect(Printer.options!.hierarchy).toEqual(expectedHierarchy);
      },
    );

    test("uses top-level deprecated option when printTypeOptions.deprecated is unset", async () => {
      expect.hasAssertions();

      Printer.options = undefined;

      await Printer.init(undefined, undefined, undefined, {
        deprecated: "group",
      });

      expect(Printer.options!.deprecated).toBe("group");
    });

    test("prefers printTypeOptions.deprecated over top-level deprecated option", async () => {
      expect.hasAssertions();

      Printer.options = undefined;

      await Printer.init(undefined, undefined, undefined, {
        deprecated: "group",
        printTypeOptions: {
          deprecated: "skip",
        },
      });

      expect(Printer.options!.deprecated).toBe("skip");
    });
  });

  describe("printHeader()", () => {
    test("returns a l1 title if no frontmatter support", () => {
      expect.hasAssertions();

      const header = Printer.printHeader(
        "an-object-type-name",
        "An Object Type Name",
        { ...DEFAULT_OPTIONS, frontMatter: false },
      );

      expect(header).toBe(
        `# An Object Type Name

`,
      );
    });

    test("returns a MDX frontmatter document header", () => {
      expect.hasAssertions();

      vi.spyOn(Utils, "formatFrontMatterObject").mockReturnValue([
        "id: an-object-type-name",
        "title: An Object Type Name",
      ]);

      const header = Printer.printHeader(
        "an-object-type-name",
        "An Object Type Name",
        DEFAULT_OPTIONS,
      );

      expect(header).toMatchInlineSnapshot(`
            "---
            id: an-object-type-name
            title: An Object Type Name
            ---"
          `);
    });

    test("returns a MDX frontmatter document header with custom info", () => {
      expect.hasAssertions();

      vi.spyOn(Utils, "formatFrontMatterObject").mockReturnValue([
        "draft: true",
        "hide_table_of_contents: null",
        "id: an-object-type-name",
        "title: An Object Type Name",
      ]);

      const header = Printer.printHeader(
        "an-object-type-name",
        "An Object Type Name",
        {
          ...DEFAULT_OPTIONS,
          frontMatter: { draft: true, hide_table_of_contents: null },
        },
      );

      expect(header).toMatchInlineSnapshot(`
            "---
            draft: true
            hide_table_of_contents: null
            id: an-object-type-name
            title: An Object Type Name
            ---"
          `);
    });

    test("prints only the frontmatter when the formatter has a page title", () => {
      expect.hasAssertions();

      const formatMDXTitle = vi.fn();

      const header = Printer.printHeader("foo", "Foo", {
        ...DEFAULT_OPTIONS,
        formatMDXFrontmatter: vi.fn().mockReturnValue("---\nid: foo\n---"),
        formatMDXTitle,
      });

      expect(header).toBe("---\nid: foo\n---");
      expect(formatMDXTitle).not.toHaveBeenCalled();
    });

    test("leaves the title to printTitle when frontmatter is disabled and the formatter has a page title", () => {
      expect.hasAssertions();

      const header = Printer.printHeader("foo", "Foo", {
        ...DEFAULT_OPTIONS,
        frontMatter: false,
        formatMDXTitle: vi.fn(),
      });

      expect(header).toBe("");
    });

    test("forwards options.entity to formatMDXFrontmatter as page context", () => {
      expect.hasAssertions();

      const formatMDXFrontmatter = vi.fn().mockReturnValue("");

      Printer.printHeader("an-object-type-name", "An Object Type Name", {
        ...DEFAULT_OPTIONS,
        entity: "objects",
        formatMDXFrontmatter,
      });

      expect(formatMDXFrontmatter.mock.calls[0]?.[2]).toEqual({
        entity: "objects",
      });
    });

    test("forwards an undefined entity when options.entity is not set", () => {
      expect.hasAssertions();

      const formatMDXFrontmatter = vi.fn().mockReturnValue("");

      Printer.printHeader("an-object-type-name", "An Object Type Name", {
        ...DEFAULT_OPTIONS,
        formatMDXFrontmatter,
      });

      expect(formatMDXFrontmatter.mock.calls[0]?.[2]).toEqual({
        entity: undefined,
      });
    });
  });

  describe("printTitle()", () => {
    test("returns an empty string when the formatter has no page title", () => {
      expect.hasAssertions();

      expect(Printer.printTitle("Foo", DEFAULT_OPTIONS)).toBe("");
    });

    test.each([
      { frontMatter: undefined },
      { frontMatter: {} },
      { frontMatter: false as const },
    ])(
      "prints the formatter page title whatever the frontmatter option ($frontMatter)",
      ({ frontMatter }) => {
        expect.hasAssertions();

        const title = Printer.printTitle("Foo", {
          ...DEFAULT_OPTIONS,
          frontMatter,
          formatMDXTitle: (value: string) => {
            return `# ${value}`;
          },
        });

        expect(title).toBe("# Foo");
      },
    );
  });

  describe("printCode()", () => {
    test.each(types)(
      "returns a Markdown graphql codeblock with type $name",
      ({ type, printCode, name, guard }: Record<string, unknown>) => {
        expect.hasAssertions();

        vi.spyOn(GraphQL, guard).mockReturnValue(true);
        vi.spyOn(GraphQLPrinter, printCode).mockReturnValue(name);

        const code = Printer.printCode(type, DEFAULT_OPTIONS);

        expect(code).toMatchSnapshot();
      },
    );

    test("returns a Markdown codeblock with non supported message for unsupported type", () => {
      expect.hasAssertions();

      const type = "TestFooBarType";

      const code = Printer.printCode(type, DEFAULT_OPTIONS);

      expect(code).toMatchSnapshot();
    });

    test("uses a fence longer than any backtick run in the generated code", () => {
      expect.hasAssertions();

      vi.spyOn(GraphQL, "isOperation").mockReturnValue(true);
      vi.spyOn(GraphQLPrinter, "printCodeOperation").mockReturnValue(
        "field: ID\n```\n<img src=x />",
      );

      const code = Printer.printCode({ name: "x" }, DEFAULT_OPTIONS);

      expect(code).toBe("\n````graphql\nfield: ID\n```\n<img src=x />\n````\n");
    });

    test("passes namespace parts to printCodeOperation", () => {
      expect.hasAssertions();

      vi.spyOn(GraphQL, "isOperation").mockReturnValue(true);
      const printCodeOperationSpy = vi
        .spyOn(GraphQLPrinter, "printCodeOperation")
        .mockReturnValue(`aggregatePlayers: ID\n`);

      Printer.printCode(
        { name: "aggregatePlayers" },
        {
          ...DEFAULT_OPTIONS,
          operationNamespaceParts: ["analytics", "admin"],
        },
      );

      expect(printCodeOperationSpy).toHaveBeenCalledWith(
        { name: "aggregatePlayers" },
        expect.objectContaining({
          operationNamespaceParts: ["analytics", "admin"],
        }),
      );
    });
  });

  describe("printBadge()", () => {
    test("delegates to badge.printBadge with the given badge and options", () => {
      expect.hasAssertions();

      const badge = { text: "Required" };
      const spy = vi
        .spyOn(BadgePrinter, "printBadge")
        .mockReturnValue("<mark>Required</mark>" as MDXString);

      const result = Printer.printBadge(badge, DEFAULT_OPTIONS);

      expect(spy).toHaveBeenCalledWith(badge, DEFAULT_OPTIONS);
      expect(result).toBe("<mark>Required</mark>");
    });
  });

  describe("printTypeMetadata()", () => {
    test.each(types)(
      "returns a Markdown graphql codeblock with type $name",
      ({ type, printMeta, name, guard }: Record<string, unknown>) => {
        expect.hasAssertions();

        vi.spyOn(GraphQL, guard).mockReturnValue(true);
        const spy = vi.spyOn(GraphQLPrinter, printMeta).mockReturnValue(name);

        Printer.printTypeMetadata(type, DEFAULT_OPTIONS);

        expect(spy).toHaveBeenCalledWith(type, DEFAULT_OPTIONS);
      },
    );

    test("returns undefined for unsupported type", async () => {
      expect.hasAssertions();

      const type = "TestFooBarType";

      const code = await Printer.printTypeMetadata(type, DEFAULT_OPTIONS);

      expect(code).toBeUndefined();

      // No metadata printer may have been routed to for an unsupported type.
      const metadataPrinters = Object.entries(GraphQLPrinter).filter(
        ([printerName]) => {
          return printerName.endsWith("Metadata");
        },
      );
      for (const [, printer] of metadataPrinters) {
        expect(printer).not.toHaveBeenCalled();
      }
    });
  });

  describe("printType()", () => {
    const methods = [
      "printCode",
      "printDescription",
      "printHeader",
      "printRelations",
      "printTypeMetadata",
    ] as const;

    test.each(types)(
      "returns a Markdown formatted content for type $name",
      async ({ name, type }: { name: string; type: unknown }) => {
        expect.hasAssertions();

        vi.spyOn(Link, "hasPrintableDirective").mockReturnValue(true);

        const spies = methods.map((method) => {
          return vi.spyOn(Printer, method).mockReturnValue("");
        });

        await Printer.printType(name, type);

        spies.forEach((spy) => {
          expect(spy).toHaveBeenCalledTimes(1);
        });
      },
    );

    test("returns undefined if no type", async () => {
      expect.hasAssertions();

      const printedType = await Printer.printType("any", null);

      expect(printedType).toBeUndefined();
    });

    test("returns undefined if no name", async () => {
      expect.hasAssertions();

      const printedType = await Printer.printType(undefined, "any");

      expect(printedType).toBeUndefined();
    });

    test("returns undefined if type has no printable directive", async () => {
      expect.hasAssertions();
      vi.spyOn(Link, "hasPrintableDirective").mockReturnValueOnce(false);
      const printedType = await Printer.printType("any", null);

      expect(printedType).toBeUndefined();
    });
  });

  describe("printMetaTags", () => {
    test.each([
      { options: {} },
      { options: { metatags: undefined } },
      { options: { metatags: [] } },
    ])(
      "return empty string if no metatags set",
      ({ options }: Record<string, unknown>) => {
        expect.assertions(1);

        expect(Printer.printMetaTags({}, options as PrintTypeOptions)).toBe("");
      },
    );

    test("returns a formatted head tag with meta tags", () => {
      expect.assertions(1);

      const metatags = [
        { charSet: "utf-8" },
        { name: "robot", contents: "none" },
      ];

      expect(
        Printer.printMetaTags({}, { metatags } as unknown as PrintTypeOptions),
      ).toBe(`<head>
<meta charSet="utf-8" />
<meta name="robot" contents="none" />
</head>`);
    });
  });

  describe("printExample()", () => {
    test("returns a Markdown graphql codeblock with example", () => {
      expect.hasAssertions();

      const options = {
        ...DEFAULT_OPTIONS,
        schema: {
          getDirective: (name: string) => {
            return { name } as GraphQLDirective;
          },
        } as GraphQLSchema,
      } as PrintTypeOptions;

      const spy = vi
        .spyOn(ExamplePrinter, "printExample")
        .mockReturnValue("This is an example");

      const code = Printer.printExample(GraphQLString, options);

      expect(spy).toHaveBeenCalledWith(GraphQLString, options);
      expect(code).toMatchSnapshot();
    });

    test("returns undefined if printExample returns undefined", () => {
      expect.hasAssertions();

      vi.spyOn(ExamplePrinter, "printExample").mockReturnValue(undefined);

      const code = Printer.printExample(GraphQLString, DEFAULT_OPTIONS);

      expect(code).toBeUndefined();
    });

    test("returns undefined if printTypeOptions.exampleSection directive is invalid", () => {
      expect.hasAssertions();

      const spy = vi
        .spyOn(ExamplePrinter, "printExample")
        .mockReturnValue(undefined);

      const code = Printer.printExample(GraphQLString, {
        ...DEFAULT_OPTIONS,
        schema: {
          getDirective: () => {
            return undefined;
          },
        } as unknown as GraphQLSchema,
      });

      expect(spy).toHaveBeenCalled();
      expect(code).toBeUndefined();
    });
  });

  describe("printCodeAsync()", () => {
    const mockEventEmitter = {
      emitAsync: vi
        .fn()
        .mockResolvedValue({ errors: [], defaultPrevented: false }),
    };

    beforeEach(() => {
      // Reset eventEmitter before each test
      (Printer as any).eventEmitter = null;
    });

    afterEach(() => {
      (Printer as any).eventEmitter = null;
    });

    test("returns printCode output when no event emitter is configured", async () => {
      expect.hasAssertions();

      vi.spyOn(GraphQL, "isEnumType").mockReturnValue(true);
      vi.spyOn(GraphQLPrinter, "printCodeEnum").mockReturnValue(
        "enum Test { }",
      );

      const result = await Printer.printCodeAsync({ name: "Test" }, "test", {
        ...DEFAULT_OPTIONS,
      });

      expect(result).toContain("enum Test { }");
    });

    test("emits BEFORE_PRINT_CODE and AFTER_PRINT_CODE events when emitter is configured", async () => {
      expect.hasAssertions();

      (Printer as any).eventEmitter = mockEventEmitter;
      vi.spyOn(GraphQL, "isEnumType").mockReturnValue(true);
      vi.spyOn(GraphQLPrinter, "printCodeEnum").mockReturnValue(
        "enum Test { }",
      );

      await Printer.printCodeAsync({ name: "Test" }, "test", {
        ...DEFAULT_OPTIONS,
      });

      expect(mockEventEmitter.emitAsync).toHaveBeenCalledTimes(2);
      expect(mockEventEmitter.emitAsync).toHaveBeenCalledWith(
        "print:beforePrintCode",
        expect.objectContaining({
          data: expect.objectContaining({
            typeName: "test",
          }),
        }),
      );
      expect(mockEventEmitter.emitAsync).toHaveBeenCalledWith(
        "print:afterPrintCode",
        expect.objectContaining({
          output: expect.any(String),
        }),
      );
    });

    test("returns modified output from event handler", async () => {
      expect.hasAssertions();

      const modifiedEmitter = {
        emitAsync: vi
          .fn()
          .mockImplementation(
            async (_eventName: string, event: Record<string, unknown>) => {
              if (_eventName === "print:afterPrintCode") {
                event.output = "MODIFIED: " + (event.output as string);
              }
              return { errors: [], defaultPrevented: false };
            },
          ),
      };

      (Printer as any).eventEmitter = modifiedEmitter;
      vi.spyOn(GraphQL, "isEnumType").mockReturnValue(true);
      vi.spyOn(GraphQLPrinter, "printCodeEnum").mockReturnValue(
        "enum Test { }",
      );

      const result = await Printer.printCodeAsync({ name: "Test" }, "test", {
        ...DEFAULT_OPTIONS,
      });

      expect(result).toContain("MODIFIED:");
    });

    test("returns output from beforeEvent when default is prevented", async () => {
      expect.hasAssertions();

      const preventingEmitter = {
        emitAsync: vi
          .fn()
          .mockImplementation(
            async (_eventName: string, event: Record<string, unknown>) => {
              if (_eventName === "print:beforePrintCode") {
                event.output = "CUSTOM OUTPUT";
                event.defaultPrevented = true;
              }
              return { errors: [], defaultPrevented: event.defaultPrevented };
            },
          ),
      };

      (Printer as any).eventEmitter = preventingEmitter;
      vi.spyOn(GraphQL, "isEnumType").mockReturnValue(true);
      vi.spyOn(GraphQLPrinter, "printCodeEnum").mockReturnValue(
        "enum Test { }",
      );

      const result = await Printer.printCodeAsync({ name: "Test" }, "test", {
        ...DEFAULT_OPTIONS,
      });

      expect(result).toBe("CUSTOM OUTPUT");
    });
  });

  describe("printType() with events", () => {
    const mockEventEmitter = {
      emitAsync: vi
        .fn()
        .mockResolvedValue({ errors: [], defaultPrevented: false }),
    };

    beforeEach(() => {
      (Printer as any).eventEmitter = null;
      vi.spyOn(Link, "hasPrintableDirective").mockReturnValue(true);
      // Mock printDescription since it's a static property pointing to external function
      (Printer as any).printDescription = vi.fn().mockReturnValue("");
    });

    afterEach(() => {
      (Printer as any).eventEmitter = null;
    });

    test("emits BEFORE_PRINT_TYPE and AFTER_PRINT_TYPE events when emitter is configured", async () => {
      expect.hasAssertions();

      (Printer as any).eventEmitter = mockEventEmitter;

      // Mock all the print methods to return empty strings
      vi.spyOn(Printer, "printHeader").mockReturnValue("");
      vi.spyOn(Printer, "printMetaTags").mockReturnValue("");
      vi.spyOn(Printer, "printCode").mockReturnValue("");
      vi.spyOn(Printer, "printTypeMetadata").mockReturnValue("");
      vi.spyOn(Printer, "printRelations").mockReturnValue("");
      vi.spyOn(Printer, "printExample").mockReturnValue("");

      await Printer.printType("test", { name: "Test" });

      expect(mockEventEmitter.emitAsync).toHaveBeenCalledWith(
        "print:beforePrintType",
        expect.objectContaining({
          data: expect.objectContaining({
            name: "test",
          }),
        }),
      );
      expect(mockEventEmitter.emitAsync).toHaveBeenCalledWith(
        "print:afterPrintType",
        expect.objectContaining({
          output: expect.any(String),
        }),
      );
    });

    test("returns modified output from AFTER_PRINT_TYPE event handler", async () => {
      expect.hasAssertions();

      const modifiedEmitter = {
        emitAsync: vi
          .fn()
          .mockImplementation(
            async (_eventName: string, event: Record<string, unknown>) => {
              if (_eventName === "print:afterPrintType") {
                event.output = "COMPLETELY REPLACED OUTPUT";
              }
              return { errors: [], defaultPrevented: false };
            },
          ),
      };

      (Printer as any).eventEmitter = modifiedEmitter;
      vi.spyOn(Printer, "printHeader").mockReturnValue("# Test");
      vi.spyOn(Printer, "printMetaTags").mockReturnValue("");
      vi.spyOn(Printer, "printCode").mockReturnValue("");
      vi.spyOn(Printer, "printTypeMetadata").mockReturnValue("");
      vi.spyOn(Printer, "printRelations").mockReturnValue("");
      vi.spyOn(Printer, "printExample").mockReturnValue("");

      const result = await Printer.printType("test", { name: "Test" });

      expect(result).toBe("COMPLETELY REPLACED OUTPUT");
    });

    test("returns output from BEFORE_PRINT_TYPE when default is prevented", async () => {
      expect.hasAssertions();

      const preventingEmitter = {
        emitAsync: vi
          .fn()
          .mockImplementation(
            async (_eventName: string, event: Record<string, unknown>) => {
              if (_eventName === "print:beforePrintType") {
                event.output = "SKIPPED - Custom docs";
                event.defaultPrevented = true;
              }
              return { errors: [], defaultPrevented: event.defaultPrevented };
            },
          ),
      };

      Printer.eventEmitter = preventingEmitter;

      const result = await Printer.printType("test", { name: "Test" });

      expect(result).toBe("SKIPPED - Custom docs");
      // Should only have called beforePrintType, not afterPrintType
      expect(preventingEmitter.emitAsync).toHaveBeenCalledTimes(1);
    });

    test("prints the page title section after the header sections", async () => {
      expect.hasAssertions();

      Printer.eventEmitter = null;

      vi.spyOn(Printer, "printHeader").mockReturnValue("---\nid: test\n---");
      vi.spyOn(Printer, "printMetaTags").mockReturnValue("");
      vi.spyOn(Printer, "printCode").mockReturnValue("CODE");
      vi.spyOn(Printer, "printTypeMetadata").mockReturnValue("");
      vi.spyOn(Printer, "printRelations").mockReturnValue("");
      vi.spyOn(Printer, "printExample").mockReturnValue("");
      vi.spyOn(Printer, "printTitle").mockReturnValue("# Test");
      (Printer as any).mdxDeclaration = "MDX DECLARATION";

      const result = await Printer.printType("test", { name: "Test" });

      expect(Printer.printTitle).toHaveBeenCalledTimes(1);
      expect(result).toBe(
        "---\nid: test\n---\n\nMDX DECLARATION\n\n# Test\n\nCODE",
      );
    });

    test("exposes the page title section to BEFORE_COMPOSE_PAGE_TYPE handlers", async () => {
      expect.hasAssertions();

      let capturedSections: Maybe<PageSections>;
      Printer.eventEmitter = {
        emitAsync: vi
          .fn()
          .mockImplementation(
            async (eventName: string, event: Record<string, unknown>) => {
              if (eventName === "print:beforeComposePageType") {
                capturedSections = (
                  event as { data: { sections: PageSections } }
                ).data.sections;
              }
              return { errors: [], defaultPrevented: false };
            },
          ),
      };

      vi.spyOn(Printer, "printHeader").mockReturnValue("");
      vi.spyOn(Printer, "printMetaTags").mockReturnValue("");
      vi.spyOn(Printer, "printCode").mockReturnValue("");
      vi.spyOn(Printer, "printTypeMetadata").mockReturnValue("");
      vi.spyOn(Printer, "printRelations").mockReturnValue("");
      vi.spyOn(Printer, "printExample").mockReturnValue("");
      vi.spyOn(Printer, "printTitle").mockReturnValue("# Test");

      await Printer.printType("test", { name: "Test" });

      expect(capturedSections?.title).toEqual({ content: "# Test" });
    });

    test("renders content sections when no event emitter is configured", async () => {
      expect.hasAssertions();

      // Ensure no emitter
      Printer.eventEmitter = null;

      vi.spyOn(Printer, "printHeader").mockReturnValue("# Test");
      vi.spyOn(Printer, "printMetaTags").mockReturnValue("");
      vi.spyOn(Printer, "printCode").mockReturnValue("CODE");
      vi.spyOn(Printer, "printTypeMetadata").mockReturnValue("META");
      vi.spyOn(Printer, "printRelations").mockReturnValue("RELATIONS");
      vi.spyOn(Printer, "printExample").mockReturnValue({
        title: "Example",
        content: "EXAMPLE",
      });

      const result = await Printer.printType("test", { name: "Test" });

      expect(result).toBeDefined();
      expect(typeof result).toBe("string");
      expect(result).toContain("CODE");
      expect(result).toContain("META");
      expect(result).toContain("RELATIONS");
      expect(result).toContain("Example");
      expect(result).toContain("EXAMPLE");
    });

    test("ignores prototype and header compose keys from event output", async () => {
      expect.hasAssertions();

      const filteringEmitter = {
        emitAsync: vi
          .fn()
          .mockImplementation(
            async (_eventName: string, event: Record<string, unknown>) => {
              if (_eventName === "print:beforeComposePageType") {
                const typedEvent = event as {
                  data: { sections: PageSections };
                  output: string[];
                };
                typedEvent.data.sections["customSection"] = {
                  title: "Custom Section",
                  content: "CUSTOM CONTENT",
                };
                typedEvent.output = [
                  "header",
                  "metatags",
                  "mdxDeclaration",
                  "code",
                  "customSection",
                  "toString",
                  "unknown",
                ];
              }
              return { errors: [], defaultPrevented: false };
            },
          ),
      };

      Printer.eventEmitter = filteringEmitter;

      vi.spyOn(Printer, "printHeader").mockReturnValue("# Test");
      vi.spyOn(Printer, "printMetaTags").mockReturnValue("HEAD META TAGS");
      vi.spyOn(Printer, "printCode").mockReturnValue("CODE");
      (Printer as any).mdxDeclaration = "MDX DECLARATION";
      vi.spyOn(Printer, "printTypeMetadata").mockReturnValue("TYPE METADATA");
      vi.spyOn(Printer, "printRelations").mockReturnValue("RELATIONS");
      vi.spyOn(Printer, "printExample").mockReturnValue({
        title: "Example",
        content: "EXAMPLE",
      });

      const result = await Printer.printType("test", { name: "Test" });

      expect(result.match(/# Test/g)).toHaveLength(1);
      expect(result.match(/HEAD META TAGS/g)).toHaveLength(1);
      expect(result.match(/MDX DECLARATION/g)).toHaveLength(1);
      expect(result).toContain("# Test");
      expect(result).toContain("CODE");
      expect(result).toContain("CUSTOM CONTENT");
      expect(result).not.toContain("TYPE METADATA");
      expect(result).not.toContain("RELATIONS");
      expect(result).not.toContain("EXAMPLE");
      expect(result).not.toContain("toString");
    });

    test("event handler can inject and render custom sections via index key", async () => {
      expect.hasAssertions();

      let capturedSections: PageSections | undefined;

      const customSectionEmitter = {
        emitAsync: vi
          .fn()
          .mockImplementation(
            async (_eventName: string, event: Record<string, unknown>) => {
              if (_eventName === "print:beforeComposePageType") {
                const typedEvent = event as {
                  data: { sections: PageSections };
                  output: string[];
                };
                // Inject a custom section into the sections map
                typedEvent.data.sections["customSection"] = {
                  title: "Custom Section",
                  content: "CUSTOM CONTENT",
                };
                // Inject a null custom section (Maybe allows null/undefined)
                typedEvent.data.sections["nullableSection"] = null;
                capturedSections = typedEvent.data.sections;
                // Include custom section and a known key in the output order
                typedEvent.output = ["code", "customSection"];
              }
              return { errors: [], defaultPrevented: false };
            },
          ),
      };

      Printer.eventEmitter = customSectionEmitter;

      vi.spyOn(Printer, "printHeader").mockReturnValue("# Test");
      vi.spyOn(Printer, "printMetaTags").mockReturnValue("");
      vi.spyOn(Printer, "printCode").mockReturnValue("CODE");
      vi.spyOn(Printer, "printTypeMetadata").mockReturnValue("");
      vi.spyOn(Printer, "printRelations").mockReturnValue("");
      vi.spyOn(Printer, "printExample").mockReturnValue("");

      const result = await Printer.printType("test", { name: "Test" });

      // Verify the sections object accepted custom keys via the index signature
      expect(capturedSections).toBeDefined();
      expect(capturedSections!["customSection"]).toEqual({
        title: "Custom Section",
        content: "CUSTOM CONTENT",
      });
      // Verify Maybe allows null values for custom keys
      expect(capturedSections!["nullableSection"]).toBeNull();
      // Verify known sections are still accessible
      expect(capturedSections!["code"]).toBeDefined();
      // Verify the custom section content is rendered in the final output
      expect(result).toContain("CUSTOM CONTENT");
      expect(result).toContain("CODE");
      // Verify null section is not rendered
      expect(result).not.toContain("nullableSection");
    });

    test("ignores invalid injected section values from compose hooks", async () => {
      expect.hasAssertions();

      const invalidSectionEmitter = {
        emitAsync: vi
          .fn()
          .mockImplementation(
            async (_eventName: string, event: Record<string, unknown>) => {
              if (_eventName === "print:beforeComposePageType") {
                const typedEvent = event as {
                  data: { sections: Record<string, unknown> };
                  output: string[];
                };
                typedEvent.data.sections["invalidNumber"] = 42;
                typedEvent.data.sections["invalidFunction"] = () => {
                  return "nope";
                };
                typedEvent.data.sections["titleOnlySection"] = {
                  title: "Title Only",
                  level: 3,
                };
                typedEvent.output = [
                  "code",
                  "invalidNumber",
                  "invalidFunction",
                  "titleOnlySection",
                ];
              }
              return { errors: [], defaultPrevented: false };
            },
          ),
      };

      Printer.eventEmitter = invalidSectionEmitter;

      vi.spyOn(Printer, "printHeader").mockReturnValue("# Test");
      vi.spyOn(Printer, "printMetaTags").mockReturnValue("");
      vi.spyOn(Printer, "printCode").mockReturnValue("CODE");
      vi.spyOn(Printer, "printTypeMetadata").mockReturnValue("");
      vi.spyOn(Printer, "printRelations").mockReturnValue("");
      vi.spyOn(Printer, "printExample").mockReturnValue("");

      const result = await Printer.printType("test", { name: "Test" });

      expect(result).toContain("CODE");
      expect(result).toContain("### Title Only");
      expect(result).not.toContain("invalidNumber");
      expect(result).not.toContain("invalidFunction");
    });
  });
});
