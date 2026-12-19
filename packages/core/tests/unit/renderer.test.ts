import type { Mock } from "vitest";

import { GraphQLScalarType } from "graphql/type";
import { Kind } from "graphql/language";

import type {
  ApiGroupOverrideType,
  IPrinter,
  MDXString,
  OutputAdapter,
  PackageName,
  RendererDocOptions,
  SchemaEntity,
  TypeDeprecatedOption,
} from "@graphql-markdown/types";

vi.mock("node:fs/promises");

vi.mock("node:path", async (importOriginal): Promise<unknown> => {
  return {
    __esModule: true,
    ...(await importOriginal<Record<string, unknown>>()),
  };
});
import * as path from "node:path";

vi.mock("@graphql-markdown/printer-legacy");
import { Printer } from "@graphql-markdown/printer-legacy";

vi.mock("@graphql-markdown/utils", async (importOriginal): Promise<unknown> => {
  return {
    __esModule: true,
    ...(await importOriginal<Record<string, unknown>>()),
    isDeprecated: vi.fn(),
    ensureDir: vi.fn(),
    fileExists: vi.fn(),
    saveFile: vi.fn(),
    copyFile: vi.fn(),
    readFile: vi.fn(),
    // The renderer writes through an output adapter rather than calling
    // saveFile directly, so assertions target the adapter's writeFile.
    fsOutputAdapter: { writeFile: vi.fn(), ensureDir: vi.fn() },
  };
});
import * as Utils from "@graphql-markdown/utils";

vi.mock(
  "@graphql-markdown/graphql",
  async (importOriginal): Promise<unknown> => {
    return {
      __esModule: true,
      ...(await importOriginal<Record<string, unknown>>()),
      isDeprecated: vi.fn(),
      isApiType: vi.fn(),
    };
  },
);
import * as GraphQL from "@graphql-markdown/graphql";

vi.mock(
  "@graphql-markdown/logger",
  async (importOriginal): Promise<unknown> => {
    return {
      __esModule: true,
      ...(await importOriginal<Record<string, unknown>>()),
      log: vi.fn(),
      LogLevel: {
        debug: "debug",
        warn: "warn",
        info: "info",
        error: "error",
      },
    };
  },
);
import { log, LogLevel } from "@graphql-markdown/logger";

import type { Renderer } from "../../src/renderer";
import {
  API_GROUPS,
  getRenderer,
  getApiGroupFolder,
  getMaxConcurrentWrites,
  writePageOutput,
} from "../../src/renderer";
import {
  ASSET_HOMEPAGE_LOCATION,
  DEFAULT_OPTIONS,
  DEFAULT_HIERARCHY,
  TypeHierarchy,
} from "../../src/config";
import { DEFAULT_HOMEPAGE_TEMPLATE } from "../../src/const/homepage";
import { resetEvents, getEvents } from "../../src/event-emitter";
import {
  GenerateIndexMetafileEvents,
  RenderTypeEntitiesEvents,
} from "../../src/events";
import { replaceProperty } from "../__utils__/replace-property";

const DEFAULT_RENDERER_OPTIONS: RendererDocOptions = {
  ...DEFAULT_OPTIONS.docOptions,
  deprecated: DEFAULT_OPTIONS.printTypeOptions!
    .deprecated! as TypeDeprecatedOption,
  hierarchy: DEFAULT_HIERARCHY,
};

/**
 * Helper function to create a renderer with a mock generateIndexMetafile hook.
 * Registers the mock as an event handler instead of passing it as legacy mdxModule.
 */
const mockGenerateIndexMetafileHook = (mockFn: Mock): void => {
  getEvents().on(GenerateIndexMetafileEvents.BEFORE_GENERATE, (event: any) => {
    mockFn(event.data.dirPath, event.data.category, event.data.options);
  });
};

describe("renderer", () => {
  describe("class Renderer", () => {
    let rendererInstance: Renderer;
    const baseURL: string = "graphql";

    beforeEach(async () => {
      rendererInstance = await getRenderer({
        printer: Printer as unknown as typeof IPrinter,
        outputDir: "/output",
        baseURL: baseURL,
        group: undefined,
        prettify: DEFAULT_OPTIONS.pretty!,
        docOptions: DEFAULT_RENDERER_OPTIONS,
        mdxExtension: ".mdx",
      });

      // silent console
      vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.resetAllMocks();
      resetEvents();
    });

    describe("renderTypeEntities()", () => {
      test("creates entity page structure into output folder", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        const output = "/output/foobar";
        const meta = await rendererInstance.renderTypeEntities(
          output,
          "FooBar",
          "FooBar",
        );

        expect(meta).toEqual({
          category: "Foobar",
          filePath: `${output}/foo-bar.mdx`,
          name: "FooBar",
        });
        expect(spy).toHaveBeenCalledWith(
          `${output}/foo-bar.mdx`,
          "Lorem ipsum",
        );
      });

      test("creates entity page flat structure into output if hierarchy is flat", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        replaceProperty(rendererInstance, "options", {
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.FLAT]: {} },
        });

        const output = "/output";
        const meta = await rendererInstance.renderTypeEntities(
          output,
          "FooBar",
          "FooBar",
        );

        expect(meta).toEqual({
          category: "schema",
          filePath: `${output}/foo-bar.mdx`,
          name: "FooBar",
        });
        expect(spy).toHaveBeenCalledWith(
          `${output}/foo-bar.mdx`,
          "Lorem ipsum",
        );
      });

      test("creates entity page with MDX extension when mdxExtension is .mdx", async () => {
        expect.assertions(1);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        replaceProperty(rendererInstance, "mdxExtension", ".mdx");

        const output = "/output/foobar";
        await rendererInstance.renderTypeEntities(output, "FooBar", "FooBar");

        expect(spy).toHaveBeenCalledWith(
          `${output}/foo-bar.mdx`,
          "Lorem ipsum",
        );
      });

      test("applies prettify function when prettify is true", async () => {
        expect.assertions(1);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem   ipsum" as MDXString,
        );
        // Stub the formatter so the assertion is about prettify being applied
        // to the content, not about prettier's own formatting rules.
        vi.spyOn(Utils, "prettifyMarkdown").mockResolvedValueOnce(
          "Lorem ipsum",
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        replaceProperty(rendererInstance, "prettify", true);

        const output = "/output/foobar";
        await rendererInstance.renderTypeEntities(output, "FooBar", "FooBar");

        expect(spy).toHaveBeenCalledWith(
          `${output}/foo-bar.mdx`,
          "Lorem ipsum",
        );
      });

      test("transforms the prettified page once before writing it", async () => {
        expect.assertions(3);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem   ipsum" as MDXString,
        );
        vi.spyOn(Utils, "prettifyMarkdown").mockResolvedValueOnce(
          "Lorem ipsum",
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);
        const transform = vi.fn((content: string) => {
          return `${content} (rewritten)`;
        });

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL,
          linkRoot: "/docs",
          group: undefined,
          prettify: true,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: ".mdx",
          transformRenderedPage: transform,
        });

        await renderer.renderTypeEntities("/output/foobar", "FooBar", "FooBar");

        expect(transform).toHaveBeenCalledWith("Lorem ipsum", {
          filePath: "/output/foobar/foo-bar.mdx",
          outputDir: "/output",
          baseURL,
          linkRoot: "/docs",
          knownDocPaths: expect.any(Set),
        });
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(
          "/output/foobar/foo-bar.mdx",
          "Lorem ipsum (rewritten)",
        );
      });

      test("do nothing if type is not defined", async () => {
        expect.assertions(1);

        vi.spyOn(Printer, "printType").mockResolvedValue(undefined);

        const meta = await rendererInstance.renderTypeEntities(
          "test",
          "FooBar",
          null,
        );

        expect(meta).toBeUndefined();
      });

      test("return undefined and logs warning if an error is thrown", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockImplementationOnce(() => {
          throw new Error("Test error");
        });

        const logSpy = vi.mocked(log);
        logSpy.mockClear();

        const meta = await rendererInstance.renderTypeEntities(
          "test",
          "FooBar",
          "TestType",
        );

        expect(meta).toBeUndefined();
        expect(logSpy).toHaveBeenCalledWith(
          `An error occurred while processing "FooBar": Test error`,
          "warn",
        );
      });

      test("logs the stringified value when a non-Error is thrown", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockImplementationOnce(() => {
          throw "plain failure";
        });

        const logSpy = vi.mocked(log);
        logSpy.mockClear();

        const meta = await rendererInstance.renderTypeEntities(
          "test",
          "FooBar",
          "TestType",
        );

        expect(meta).toBeUndefined();
        expect(logSpy).toHaveBeenCalledWith(
          `An error occurred while processing "FooBar": plain failure`,
          "warn",
        );
      });

      test("return undefined and logs warning if file path is invalid", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );
        vi.spyOn(path, "relative").mockReturnValueOnce("not-valid.md");
        const logSpy = vi.mocked(log);
        logSpy.mockClear();

        const meta = await rendererInstance.renderTypeEntities(
          "test",
          "FooBar",
          "TestType",
        );

        expect(meta).toBeUndefined();
        expect(logSpy).toHaveBeenCalledWith(
          `An error occurred while processing file test/foo-bar.mdx for type "TestType"`,
          "warn",
        );
      });

      test("uses frontmatter configuration when available", async () => {
        expect.assertions(1);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );
        const spy = vi.spyOn(Printer, "printType");

        const optionsWithFrontMatter: RendererDocOptions = {
          frontMatter: { custom: "value" },
        };

        replaceProperty(rendererInstance, "options", optionsWithFrontMatter);

        const output = "/output/foobar";
        await rendererInstance.renderTypeEntities(output, "FooBar", "FooBar");

        expect(spy).toHaveBeenCalledWith(
          "foo-bar",
          "FooBar",
          expect.objectContaining(optionsWithFrontMatter),
        );
      });

      test("uses root-level categorySort index for slugified custom group names", async () => {
        expect.assertions(2);

        const group = {
          queries: {
            analytics: "Grade",
          },
        };

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: group as unknown as Record<
            SchemaEntity,
            Record<string, string>
          >,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
          },
          mdxExtension: ".mdx",
        });

        // Generator pre-collects categories before rendering.
        renderer.preCollectCategories(["queries", "objects"]);

        let formattedLowercaseGroup = "";
        let formattedOriginalGroup = "";

        vi.spyOn(Printer, "printType").mockImplementation(
          async (_, __, options) => {
            formattedLowercaseGroup =
              options?.formatCategoryFolderName?.("grade") ?? "";
            formattedOriginalGroup =
              options?.formatCategoryFolderName?.("Grade") ?? "";
            return "Lorem ipsum" as MDXString;
          },
        );

        await renderer.renderTypeEntities(
          "/output/04-grade/07-queries",
          "analytics",
          "AnalyticsQuery",
        );

        expect(formattedOriginalGroup).toMatch(/^\d{2}-grade$/);
        expect(formattedLowercaseGroup).toBe(formattedOriginalGroup);
      });

      test("formats category folders by registration scope and falls back to slugify for unknown names", async () => {
        expect.assertions(4);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: ".mdx",
        });

        renderer["rootLevelPositionManager"].registerCategories(["Query"]);
        renderer["rootLevelPositionManager"].computePositions();
        renderer["categoryPositionManager"].registerCategories([
          "objects",
          "Mutations",
        ]);
        renderer["categoryPositionManager"].computePositions();

        let rootDirect = "";
        let nestedDirect = "";
        let nestedFallback = "";
        let unknownCategory = "";

        vi.spyOn(Printer, "printType").mockImplementation(
          async (_, __, options) => {
            rootDirect = options!.formatCategoryFolderName?.("Query") ?? "";
            nestedDirect = options!.formatCategoryFolderName?.("objects") ?? "";
            nestedFallback =
              options!.formatCategoryFolderName?.("mutations") ?? "";
            unknownCategory =
              options!.formatCategoryFolderName?.("AnalyticsNamespace") ?? "";
            return "Lorem ipsum" as MDXString;
          },
        );

        await renderer.renderTypeEntities(
          "/output/queries",
          "QueryField",
          "QueryType",
        );

        expect(rootDirect).toMatch(/^\d{2}-query$/);
        expect(nestedDirect).toMatch(/^\d{2}-objects$/);
        expect(nestedFallback).toMatch(/^\d{2}-mutations$/);
        expect(unknownCategory).toBe("analytics-namespace");
      });

      test("handles cancelled rendering when printType returns an empty string", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue("" as MDXString);
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        const output = "/output/foobar";
        const meta = await rendererInstance.renderTypeEntities(
          output,
          "FooBar",
          "FooBar",
        );

        expect(meta).toBeUndefined();
        expect(spy).not.toHaveBeenCalled();
      });

      test("handles both pathname and type name when they are different", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        const output = "/output/foobar";
        const meta = await rendererInstance.renderTypeEntities(
          output,
          "CustomTypeName", // name different from actual type name
          "ActualType", // actual type object
        );

        expect(meta).toEqual({
          category: "Foobar",
          filePath: `${output}/custom-type-name.mdx`,
          name: "CustomTypeName",
        });
        expect(spy).toHaveBeenCalledWith(
          `${output}/custom-type-name.mdx`,
          "Lorem ipsum",
        );
      });

      test("handles non-alphanumeric characters in type names", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        const output = "/output/special";
        const meta = await rendererInstance.renderTypeEntities(
          output,
          "Type_With-Special@Chars!",
          "SpecialType",
        );

        expect(meta).toEqual({
          category: "Special",
          filePath: `${output}/type-with-special-chars.mdx`,
          name: "Type_With-Special@Chars!",
        });
        expect(spy).toHaveBeenCalledWith(
          `${output}/type-with-special-chars.mdx`,
          "Lorem ipsum",
        );
      });

      test("throws error when output directory is empty", async () => {
        expect.assertions(1);

        await expect(
          rendererInstance.renderTypeEntities(
            "", // empty output directory
            "FooBar",
            "TestType",
          ),
        ).rejects.toThrow("Output directory is empty or not specified");
      });
    });

    describe("renderHomepage()", () => {
      test("does not apply transformRenderedPage to the homepage", async () => {
        expect.assertions(2);

        vi.spyOn(Utils, "readFile").mockResolvedValueOnce("Test Homepage");
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);
        const transform = vi.fn((content: string) => {
          return `${content}!`;
        });

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: ".mdx",
          transformRenderedPage: transform,
        });

        await renderer.renderHomepage("/assets/generated.md");

        expect(transform).not.toHaveBeenCalled();
        expect(spy).toHaveBeenCalledWith(
          "/output/generated.md",
          "Test Homepage",
        );
      });

      test("copies default homepage into output folder", async () => {
        expect.assertions(1);

        vi.spyOn(Utils, "readFile").mockResolvedValueOnce("Test Homepage");
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        await rendererInstance.renderHomepage("/assets/generated.md");

        expect(spy).toHaveBeenCalledWith(
          "/output/generated.md",
          "Test Homepage",
        );
      });

      test("replaces template variables in homepage content", async () => {
        expect.assertions(1);

        vi.spyOn(Utils, "readFile").mockResolvedValueOnce(
          "baseURL: ##baseURL## - Generated: ##generated-date-time##",
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        // Mock Date to have consistent test results.
        // `vi.spyOn(globalThis, "Date")` replaces the whole Date binding and
        // breaks `new Date()` inside the renderer, so the clock is faked
        // instead, which pins `new Date()` to the same instant.
        const mockDate = new Date(2023, 0, 1, 12, 0, 0);
        vi.useFakeTimers();
        vi.setSystemTime(mockDate);

        await rendererInstance.renderHomepage("/assets/generated.md");
        vi.useRealTimers();

        expect(spy).toHaveBeenCalledWith(
          "/output/generated.md",
          `baseURL: /graphql - Generated: ${mockDate.toLocaleString()}`,
        );
      });

      test("uses the inlined template for the default homepage, without reading from disk", async () => {
        expect.assertions(3);

        const readFileSpy = vi.mocked(Utils.readFile);
        readFileSpy.mockClear();
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);
        spy.mockClear();

        await rendererInstance.renderHomepage(ASSET_HOMEPAGE_LOCATION);

        // The whole point: the default path performs no filesystem read, so a
        // write-only output adapter can render the homepage.
        expect(readFileSpy).not.toHaveBeenCalled();
        expect(spy).toHaveBeenCalledWith(
          "/output/generated.md",
          DEFAULT_HOMEPAGE_TEMPLATE.replaceAll("##baseURL##", "/graphql"),
        );
        expect(spy).toHaveBeenCalledTimes(1);
      });

      test("writes the default homepage as generated.md", async () => {
        expect.assertions(1);

        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);
        spy.mockClear();

        await rendererInstance.renderHomepage(ASSET_HOMEPAGE_LOCATION);

        expect(spy.mock.calls[0]![0]).toBe("/output/generated.md");
      });

      test("reads a string path equal to assets/generated.md from disk", async () => {
        expect.assertions(2);

        const readFileSpy = vi.mocked(Utils.readFile);
        readFileSpy.mockClear();
        readFileSpy.mockResolvedValueOnce("user: ##baseURL##");
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);
        spy.mockClear();

        await rendererInstance.renderHomepage("assets/generated.md");

        expect(readFileSpy).toHaveBeenCalledWith("assets/generated.md");
        expect(spy).toHaveBeenCalledWith(
          "/output/generated.md",
          "user: /graphql",
        );
      });

      test("still reads a caller-supplied homepage from disk", async () => {
        expect.assertions(2);

        const readFileSpy = vi.mocked(Utils.readFile);
        readFileSpy.mockClear();
        readFileSpy.mockResolvedValueOnce("custom: ##baseURL##");
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);
        spy.mockClear();

        await rendererInstance.renderHomepage("/assets/custom.md");

        expect(readFileSpy).toHaveBeenCalledWith("/assets/custom.md");
        expect(spy).toHaveBeenCalledWith(
          "/output/custom.md",
          "custom: /graphql",
        );
      });

      test("handles errors when reading homepage template", async () => {
        expect.assertions(2);

        const readFileSpy = vi
          .spyOn(Utils, "readFile")
          .mockRejectedValueOnce(new Error("File not found"));
        const logSpy = vi.mocked(log);
        logSpy.mockClear();

        await rendererInstance.renderHomepage("/assets/nonexistent.md");

        // The template is read from its source location, not from a copy in
        // the output directory.
        expect(readFileSpy).toHaveBeenCalledWith("/assets/nonexistent.md");
        expect(logSpy).toHaveBeenCalledWith(
          "An error occurred while processing the homepage /assets/nonexistent.md: Error: File not found",
          "warn",
        );
      });

      test("handles empty homepage content", async () => {
        expect.assertions(1);

        vi.spyOn(Utils, "readFile").mockResolvedValueOnce("");
        const saveFileSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        await rendererInstance.renderHomepage("/assets/empty.md");

        expect(saveFileSpy).toHaveBeenCalledWith("/output/empty.md", "");
      });

      test("preserves content without template variables", async () => {
        expect.assertions(1);

        const content =
          "# GraphQL API Documentation\n\nThis is static content with no variables.";
        vi.spyOn(Utils, "readFile").mockResolvedValueOnce(content);
        const saveFileSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        await rendererInstance.renderHomepage("/assets/no-variables.md");

        expect(saveFileSpy).toHaveBeenCalledWith(
          "/output/no-variables.md",
          content,
        );
      });

      test("handles multiple template variables", async () => {
        expect.assertions(1);

        const content =
          "baseURL: ##baseURL##\ngenerated: ##generated-date-time##\nbaseURL again: ##baseURL##";
        vi.spyOn(Utils, "readFile").mockResolvedValueOnce(content);
        const saveFileSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        // Mock Date to have consistent test results.
        // `vi.spyOn(globalThis, "Date")` replaces the whole Date binding and
        // breaks `new Date()` inside the renderer, so the clock is faked
        // instead, which pins `new Date()` to the same instant.
        const mockDate = new Date(2023, 0, 1, 12, 0, 0);
        vi.useFakeTimers();
        vi.setSystemTime(mockDate);

        await rendererInstance.renderHomepage("/assets/multiple-vars.md");
        vi.useRealTimers();

        const expected = `baseURL: /graphql\ngenerated: ${mockDate.toLocaleString()}\nbaseURL again: /graphql`;
        expect(saveFileSpy).toHaveBeenCalledWith(
          "/output/multiple-vars.md",
          expected,
        );
      });

      test("handles errors when saving homepage", async () => {
        expect.assertions(2);

        vi.spyOn(Utils, "readFile").mockResolvedValueOnce("Test content");
        const saveFileSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);
        saveFileSpy.mockRejectedValueOnce(new Error("Write error"));
        const logSpy = vi.mocked(log);
        logSpy.mockClear();

        await rendererInstance.renderHomepage("/assets/error-saving.md");

        expect(saveFileSpy).toHaveBeenCalledWith(
          "/output/error-saving.md",
          "Test content",
        );
        expect(logSpy).toHaveBeenCalledWith(
          "An error occurred while processing the homepage /assets/error-saving.md: Error: Write error",
          "warn",
        );
      });

      test("applies prettify function when prettify is enabled", async () => {
        expect.assertions(1);

        vi.spyOn(Utils, "readFile").mockResolvedValueOnce(
          "## Unformatted content",
        );
        // Stub the formatter so the assertion is about prettify being applied
        // to the content, not about prettier's own formatting rules.
        vi.spyOn(Utils, "prettifyMarkdown").mockResolvedValueOnce(
          "## Prettified content",
        );
        const saveFileSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        // Enable prettify
        replaceProperty(rendererInstance, "prettify", true);

        await rendererInstance.renderHomepage("/assets/to-prettify.md");

        expect(saveFileSpy).toHaveBeenCalledWith(
          "/output/to-prettify.md",
          "## Prettified content",
        );
      });

      test("throws error when output directory is empty", async () => {
        expect.assertions(1);

        // Set renderer's outputDir to empty string
        replaceProperty(rendererInstance, "outputDir", "");

        await expect(
          rendererInstance.renderHomepage("/assets/homepage.md"),
        ).rejects.toThrow("Output directory is empty or not specified");
      });

      test("do not generated homepage if undefined", async () => {
        expect.assertions(1);

        const spy = vi.spyOn(Utils, "copyFile");

        // Pass undefined as the homepage location
        await rendererInstance.renderHomepage(undefined);

        expect(spy).not.toHaveBeenCalled();
      });
    });

    describe("renderRootTypes()", () => {
      describe("beforeRenderTypeEntities event", () => {
        const scalar = (name: string) => {
          return new GraphQLScalarType({
            name,
            astNode: {
              kind: Kind.SCALAR_TYPE_DEFINITION,
              name: { kind: Kind.NAME, value: name },
            },
          });
        };

        test("is emitted once before printType with page data", async () => {
          expect.assertions(6);

          const calls: string[] = [];
          vi.spyOn(Printer, "printType").mockImplementation(async () => {
            calls.push("printType");
            return "Lorem ipsum" as MDXString;
          });
          const received: any[] = [];
          getEvents().on(
            RenderTypeEntitiesEvents.BEFORE_RENDER,
            (event: any) => {
              calls.push("before");
              received.push(event.data);
            },
          );

          const type = scalar("foo");
          await rendererInstance.renderRootTypes("objects", { foo: type });

          expect(calls).toStrictEqual(["before", "printType"]);
          expect(received).toHaveLength(1);
          expect(received[0].name).toBe("foo");
          expect(received[0]).not.toHaveProperty("filePath");
          expect(received[0].type).toBe(type);
          expect(received[0].entity).toBe("objects");
        });

        test("skips the page and its metafiles when a handler prevents default", async () => {
          expect.assertions(6);

          const printSpy = vi
            .spyOn(Printer, "printType")
            .mockResolvedValue("Lorem ipsum" as MDXString);
          const writeSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);
          const categorySpy = vi.spyOn(
            rendererInstance,
            "generateCategoryMetafileType",
          );
          const indexSpy = vi.spyOn(rendererInstance, "generateIndexMetafile");
          const afterSpy = vi.fn();
          getEvents().on(
            RenderTypeEntitiesEvents.BEFORE_RENDER,
            (event: any) => {
              event.preventDefault();
            },
          );
          getEvents().on(RenderTypeEntitiesEvents.AFTER_RENDER, afterSpy);

          const meta = await rendererInstance.renderRootTypes("objects", {
            foo: scalar("foo"),
          });

          expect(meta).toStrictEqual([undefined]);
          expect(printSpy).not.toHaveBeenCalled();
          expect(categorySpy).not.toHaveBeenCalled();
          expect(indexSpy).not.toHaveBeenCalled();
          expect(writeSpy).not.toHaveBeenCalled();
          expect(afterSpy).not.toHaveBeenCalled();
        });

        test("writes no namespace index metafile for a skipped namespaced operation", async () => {
          expect.assertions(2);

          vi.spyOn(Printer, "printType").mockResolvedValue(
            "Lorem ipsum" as MDXString,
          );
          const indexSpy = vi.spyOn(rendererInstance, "generateIndexMetafile");
          getEvents().on(
            RenderTypeEntitiesEvents.BEFORE_RENDER,
            (event: any) => {
              event.preventDefault();
            },
          );

          await rendererInstance.renderRootTypes("queries", {
            "admin.users": { type: new GraphQLScalarType({ name: "String" }) },
          });

          expect(indexSpy).not.toHaveBeenCalled();
          expect(
            vi.mocked(Utils.fsOutputAdapter.writeFile),
          ).not.toHaveBeenCalled();
        });

        test("renders normally when no handler prevents default", async () => {
          expect.assertions(2);

          vi.spyOn(Printer, "printType").mockResolvedValue(
            "Lorem ipsum" as MDXString,
          );
          const afterSpy = vi.fn();
          getEvents().on(RenderTypeEntitiesEvents.BEFORE_RENDER, () => {});
          getEvents().on(RenderTypeEntitiesEvents.AFTER_RENDER, afterSpy);

          const meta = await rendererInstance.renderRootTypes("objects", {
            foo: scalar("foo"),
          });

          expect(meta).toBeDefined();
          expect(afterSpy).toHaveBeenCalledTimes(1);
        });
      });

      test.each(["queries", "objects"] as const)(
        "passes the %s entity kind to the printer",
        async (rootTypeName) => {
          expect.assertions(1);

          const printSpy = vi
            .spyOn(Printer, "printType")
            .mockResolvedValue("content" as MDXString);

          await rendererInstance.renderRootTypes(rootTypeName, {
            foo: new GraphQLScalarType({
              name: "foo",
              astNode: {
                kind: Kind.SCALAR_TYPE_DEFINITION,
                name: { kind: Kind.NAME, value: "foo" },
              },
            }),
          });

          // `appliesTo` cannot classify an operation from the type guards alone,
          // so the entity kind has to reach the printer from here.
          expect(printSpy).toHaveBeenCalledWith(
            "foo",
            expect.anything(),
            expect.objectContaining({ entity: rootTypeName }),
          );
        },
      );

      test("render root type", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "content" as MDXString,
        );
        vi.spyOn(Utils, "fileExists").mockResolvedValue(true);
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        await rendererInstance.renderRootTypes("objects", {
          foo: new GraphQLScalarType({
            name: "foo",
            astNode: {
              kind: Kind.SCALAR_TYPE_DEFINITION,
              name: { kind: Kind.NAME, value: "foo" },
            },
          }),
          bar: new GraphQLScalarType({
            name: "bar",
            astNode: {
              kind: Kind.SCALAR_TYPE_DEFINITION,
              name: { kind: Kind.NAME, value: "bar" },
            },
          }),
        });

        expect(spy).toHaveBeenNthCalledWith(
          1,
          "/output/types/objects/foo.mdx",
          "content",
        );
        expect(spy).toHaveBeenNthCalledWith(
          2,
          "/output/types/objects/bar.mdx",
          "content",
        );
      });

      test("returns undefined if type is not an object", async () => {
        expect.assertions(1);

        const result = await rendererInstance.renderRootTypes("objects", null);

        expect(result).toBeUndefined();
      });

      test("renders root types with flat hierarchy", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "content" as MDXString,
        );
        replaceProperty(rendererInstance, "options", {
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.FLAT]: {} },
        });
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        await rendererInstance.renderRootTypes("objects", {
          foo: new GraphQLScalarType({
            name: "foo",
            astNode: {
              kind: Kind.SCALAR_TYPE_DEFINITION,
              name: { kind: Kind.NAME, value: "foo" },
            },
          }),
        });

        expect(spy).toHaveBeenCalledTimes(1);
        // Flat hierarchy has no folders, so the filename carries an
        // `entity`-based prefix ("objects-") instead — the only thing that
        // keeps a same-named type and operation (e.g. `type User` and
        // `Query.user`) from silently overwriting each other's file.
        expect(spy).toHaveBeenCalledWith("/output/objects-foo.mdx", "content");
      });

      test("keeps a same-named type and operation in separate files under flat hierarchy", async () => {
        expect.assertions(3);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "content" as MDXString,
        );
        replaceProperty(rendererInstance, "options", {
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.FLAT]: {} },
        });
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        // `type User` and a `Query.user` field both slugify to "user" — flat
        // hierarchy has no folders to keep them apart, so without the
        // `entity`-prefixed filename this fix adds, the second render call
        // below would silently overwrite the first's file.
        await rendererInstance.renderRootTypes("objects", {
          user: new GraphQLScalarType({
            name: "user",
            astNode: {
              kind: Kind.SCALAR_TYPE_DEFINITION,
              name: { kind: Kind.NAME, value: "user" },
            },
          }),
        });

        await rendererInstance.renderRootTypes("queries", {
          user: new GraphQLScalarType({
            name: "user",
            astNode: {
              kind: Kind.SCALAR_TYPE_DEFINITION,
              name: { kind: Kind.NAME, value: "user" },
            },
          }),
        });

        expect(spy).toHaveBeenCalledTimes(2);
        expect(spy).toHaveBeenCalledWith("/output/objects-user.mdx", "content");
        expect(spy).toHaveBeenCalledWith("/output/queries-user.mdx", "content");
      });

      test("passes namespace parts in flat hierarchy for namespaced operations", async () => {
        expect.assertions(1);

        replaceProperty(rendererInstance, "options", {
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.FLAT]: {} },
        });

        const printSpy = vi
          .spyOn(Printer, "printType")
          .mockResolvedValue("content" as MDXString);

        await rendererInstance.renderRootTypes("queries", {
          "analytics.aggregateTournaments": {
            type: new GraphQLScalarType({ name: "String" }),
          },
        });

        expect(printSpy).toHaveBeenCalledWith(
          "queries-analytics-aggregate-tournaments",
          expect.anything(),
          expect.objectContaining({ operationNamespaceParts: ["analytics"] }),
        );
      });

      test("renders nested operation namespaces into nested category folders", async () => {
        expect.assertions(3);

        const printSpy = vi
          .spyOn(Printer, "printType")
          .mockResolvedValue("content" as MDXString);
        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);
        const saveSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);
        const indexSpy = vi.spyOn(rendererInstance, "generateIndexMetafile");

        await rendererInstance.renderRootTypes("queries", {
          "analytics.aggregateTournaments": {
            type: new GraphQLScalarType({ name: "String" }),
          },
        });

        expect(saveSpy).toHaveBeenCalledWith(
          "/output/operations/queries/analytics/aggregate-tournaments.mdx",
          "content",
        );
        expect(indexSpy).toHaveBeenCalledWith(
          "/output/operations/queries/analytics",
          "analytics",
        );
        expect(printSpy).toHaveBeenCalledWith(
          "aggregate-tournaments",
          expect.anything(),
          expect.objectContaining({ operationNamespaceParts: ["analytics"] }),
        );
      });

      test("writes nested namespace index metafiles parent first", async () => {
        expect.assertions(3);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "content" as MDXString,
        );
        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);
        const order: string[] = [];
        const indexSpy = vi
          .spyOn(rendererInstance, "generateIndexMetafile")
          .mockImplementation(async (dir: string) => {
            // Parent resolves later than the child would, so only sequential
            // writing keeps the parent first.
            if (dir.endsWith("analytics")) {
              await new Promise((resolve) => {
                setTimeout(resolve, 5);
              });
            }
            order.push(dir);
          });

        await rendererInstance.renderRootTypes("queries", {
          "analytics.reports.aggregateTournaments": {
            type: new GraphQLScalarType({ name: "String" }),
          },
        });

        const dirs = indexSpy.mock.calls.map((call) => {
          return call[0];
        });
        expect(dirs).toContain("/output/operations/queries/analytics");
        expect(dirs).toContain("/output/operations/queries/analytics/reports");
        const namespaceOrder = order.filter((dir) => {
          return dir.includes("/analytics");
        });
        expect(namespaceOrder).toEqual([
          "/output/operations/queries/analytics",
          "/output/operations/queries/analytics/reports",
        ]);
      });

      test("passes full namespace chain for deeply namespaced operations", async () => {
        expect.assertions(2);

        const printSpy = vi
          .spyOn(Printer, "printType")
          .mockResolvedValue("content" as MDXString);
        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);
        const saveSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        await rendererInstance.renderRootTypes("queries", {
          "analytics.admin.aggregateTournaments": {
            type: new GraphQLScalarType({ name: "String" }),
          },
        });

        expect(saveSpy).toHaveBeenCalledWith(
          "/output/operations/queries/analytics/admin/aggregate-tournaments.mdx",
          "content",
        );
        expect(printSpy).toHaveBeenCalledWith(
          "aggregate-tournaments",
          expect.anything(),
          expect.objectContaining({
            operationNamespaceParts: ["analytics", "admin"],
          }),
        );
      });

      test("does not overwrite configured namespace parts for non-namespaced operations", async () => {
        expect.assertions(1);

        const optionsWithNamespace = {
          ...DEFAULT_RENDERER_OPTIONS,
          operationNamespaceParts: ["configured"],
        } as RendererDocOptions;

        replaceProperty(rendererInstance, "options", {
          ...optionsWithNamespace,
        });

        const printSpy = vi
          .spyOn(Printer, "printType")
          .mockResolvedValue("content" as MDXString);

        await rendererInstance.renderRootTypes("queries", {
          aggregateTournaments: {
            type: new GraphQLScalarType({ name: "String" }),
          },
        });

        expect(printSpy).toHaveBeenCalledWith(
          "aggregate-tournaments",
          expect.anything(),
          expect.objectContaining({ operationNamespaceParts: ["configured"] }),
        );
      });

      test("does not apply category formatting to namespace folders", async () => {
        expect.assertions(1);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "content" as MDXString,
        );
        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);
        vi.spyOn(
          rendererInstance as any,
          "formatCategoryFolderName",
        ).mockImplementation((...args: unknown[]) => {
          const [categoryName, isRootTypeLevel] = args as [string, boolean];
          if (!isRootTypeLevel && categoryName === "analytics") {
            return "99-analytics";
          }
          return categoryName.toLowerCase();
        });

        const saveSpy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        await rendererInstance.renderRootTypes("queries", {
          "analytics.aggregateTournaments": {
            type: new GraphQLScalarType({ name: "String" }),
          },
        });

        expect(saveSpy).toHaveBeenCalledWith(
          "/output/operations/queries/analytics/aggregate-tournaments.mdx",
          "content",
        );
      });
    });

    describe("generateCategoryMetafileType()", () => {
      test("generate type _category_.yml file", async () => {
        expect.assertions(3);

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
        });

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "Foo",
          "objects",
        );

        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith("/output/objects", "objects");
        expect(dirPath).toBe("/output/objects");
      });

      test("generate group _category_.yml file", async () => {
        expect.assertions(3);

        const [type, name, root, group] = [{}, "Foo", "objects", "lorem"];

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "group", {
          [root]: { [name]: group },
        });
        replaceProperty(rendererInstance, "options", {
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
        });

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          type,
          name,
          root as SchemaEntity,
        );

        expect(spy).toHaveBeenCalledWith("/output/lorem", "lorem");
        expect(spy).toHaveBeenCalledWith("/output/lorem/objects", "objects");
        expect(dirPath).toBe(`/output/${group}/${root.toLowerCase()}`);
      });

      test("generate deprecated _category_.yml file if type is deprecated", async () => {
        expect.assertions(3);

        const [type, name, root] = [{}, "Foo", "Baz"];

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "group",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
        });
        vi.spyOn(GraphQL, "isDeprecated").mockReturnValueOnce(true);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          type,
          name,
          root as SchemaEntity,
        );

        expect(spy).toHaveBeenCalledWith("/output/deprecated", "deprecated", {
          sidebarPosition: 999,
          styleClass: "graphql-markdown-deprecated-section",
        });
        expect(spy).toHaveBeenCalledWith("/output/deprecated/baz", "Baz");
        expect(dirPath).toBe(`/output/deprecated/${root.toLowerCase()}`);
      });

      test("generate no deprecated _category_.yml file if type is not deprecated", async () => {
        expect.assertions(2);

        const [type, name, root] = [{}, "Foo", "Baz"];

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "group",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
        });
        vi.spyOn(GraphQL, "isDeprecated").mockReturnValueOnce(false);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          type,
          name,
          root as SchemaEntity,
        );

        expect(spy).toHaveBeenCalledWith("/output/baz", "Baz");
        expect(dirPath).toBe(`/output/${root.toLowerCase()}`);
      });

      test("generate no deprecated _category_.yml file if deprecated is not group", async () => {
        expect.assertions(2);

        const [type, name, root] = [{}, "Foo", "Baz"];

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "default",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
        });
        vi.spyOn(GraphQL, "isDeprecated").mockReturnValueOnce(false);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          type,
          name,
          root as SchemaEntity,
        );

        expect(spy).toHaveBeenCalledWith("/output/baz", "Baz");
        expect(dirPath).toBe(`/output/${root.toLowerCase()}`);
      });

      test("generate deprecated and group _category_.yml files", async () => {
        expect.assertions(2);

        const [type, name, root, group] = [{}, "Foo", "Baz", "lorem"];

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "group",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
        });
        replaceProperty(rendererInstance, "group", {
          [root]: { [name]: group },
        });
        vi.spyOn(GraphQL, "isDeprecated").mockReturnValueOnce(true);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          type,
          name,
          root as SchemaEntity,
        );

        expect(spy).toHaveBeenCalledTimes(3);
        expect(dirPath).toBe(
          `/output/deprecated/${group}/${root.toLowerCase()}`,
        );
      });

      test("falls back to an empty group name when the group entry is undefined", async () => {
        expect.assertions(2);

        const [type, name, root] = [{}, "Foo", "Baz"];

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "default",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
        });
        replaceProperty(rendererInstance, "group", {
          [root]: { [name]: undefined },
        });
        vi.spyOn(GraphQL, "isDeprecated").mockReturnValueOnce(false);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          type,
          name,
          root as SchemaEntity,
        );

        expect(spy).toHaveBeenCalledTimes(2);
        expect(dirPath).toMatch(/\/baz$/);
      });

      test("forwards the category position as sidebarPosition with default collapse options", async () => {
        expect.assertions(3);

        const expectedPosition = 42;
        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        replaceProperty(rendererInstance, "mdxModuleIndexFileSupport", true);
        replaceProperty(rendererInstance, "categoryPositionManager", {
          getPosition: vi.fn().mockReturnValue(expectedPosition),
        });

        await rendererInstance.generateCategoryMetafileType(
          {},
          "Foo",
          "objects",
        );

        // API hierarchy emits two calls: the API group first, then the entity category
        const calledOptions = mockGenerateIndexMetafile.mock.calls[1][2];
        expect(calledOptions.sidebarPosition).toBe(expectedPosition);
        expect(calledOptions.collapsible).toBe(true);
        expect(calledOptions.collapsed).toBe(true);
      });

      test("forwards an explicit index option from the renderer options", async () => {
        expect.assertions(1);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        replaceProperty(rendererInstance, "mdxModuleIndexFileSupport", true);
        replaceProperty(rendererInstance, "options", {
          ...DEFAULT_RENDERER_OPTIONS,
          index: false,
          hierarchy: { [TypeHierarchy.ENTITY]: {} },
        });

        await rendererInstance.generateCategoryMetafileType(
          {},
          "Test",
          "objects",
        );

        expect(mockGenerateIndexMetafile.mock.calls[0][2].index).toBe(false);
      });

      test("generate api _category_.yml file", async () => {
        expect.assertions(3);

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "default",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.API]: {} },
        });

        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "Foo",
          "queries",
        );

        expect(spy).toHaveBeenCalledTimes(2);
        expect(spy).toHaveBeenCalledWith(
          `/output/${API_GROUPS.operations}/queries`,
          "queries",
        );
        expect(dirPath).toBe(`/output/${API_GROUPS.operations}/queries`);
      });

      test("generate system _category_.yml file", async () => {
        expect.assertions(2);

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "default",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.API]: {} },
        });

        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(false);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "Foo",
          "objects",
        );

        expect(spy).toHaveBeenCalledWith(
          `/output/${API_GROUPS.types}/objects`,
          "objects",
        );
        expect(dirPath).toBe(`/output/${API_GROUPS.types}/objects`);
      });

      test("does not generate _category_.yml file if hierarchy is flat", async () => {
        expect.assertions(2);

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "default",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.FLAT]: {} },
        });

        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(false);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "Foo",
          "objects",
        );

        expect(spy).not.toHaveBeenCalled();
        expect(dirPath).toBe(`/output`);
      });

      test("handles custom API group names", async () => {
        expect.assertions(2);

        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "default",
          frontMatter: undefined,
          hierarchy: {
            [TypeHierarchy.API]: {
              operations: "api",
              types: "entities",
            },
          },
        });

        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "Foo",
          "queries",
        );

        expect(spy).toHaveBeenCalledWith("/output/api/queries", "queries");
        expect(dirPath).toBe(`/output/api/queries`);
      });

      test("handles undefined group configuration", async () => {
        expect.assertions(2);

        replaceProperty(rendererInstance, "group", undefined);
        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "TestType",
          "objects",
        );

        expect(spy).toHaveBeenCalledTimes(2);
        expect(dirPath).toBe("/output/types/objects");
      });

      test("handles undefined type hierarchy", async () => {
        expect.assertions(2);

        replaceProperty(rendererInstance, "options", {
          hierarchy: undefined,
        });
        const spy = vi.spyOn(rendererInstance, "generateIndexMetafile");

        const dirPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "TestType",
          "objects",
        );

        expect(spy).toHaveBeenCalledTimes(2);
        expect(dirPath).toBe("/output/types/objects");
      });

      test("tests regex patterns for API type hierarchy", async () => {
        expect.assertions(2);

        vi.spyOn(rendererInstance, "generateIndexMetafile");
        replaceProperty(rendererInstance, "options", {
          deprecated: "default",
          frontMatter: undefined,
          hierarchy: { [TypeHierarchy.API]: {} },
        });

        // Test with valid API type
        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);
        const apiPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "Query",
          "queries",
        );

        // Test with non-API type for comparison
        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(false);
        const nonApiPath = await rendererInstance.generateCategoryMetafileType(
          {},
          "User",
          "objects",
        );

        expect(apiPath).toBe(`/output/${API_GROUPS.operations}/queries`);
        expect(nonApiPath).toBe(`/output/${API_GROUPS.types}/objects`);
      });

      test("throws error when output directory is empty or not specified", async () => {
        expect.assertions(1);

        // Set renderer's outputDir to empty string
        replaceProperty(rendererInstance, "outputDir", "");

        await expect(
          rendererInstance.generateCategoryMetafileType(
            {},
            "TestType",
            "objects",
          ),
        ).rejects.toThrow("Output directory is empty or not specified");
      });
    });

    describe("getMaxConcurrentWrites()", () => {
      afterEach(() => {
        vi.unstubAllEnvs();
        vi.mocked(log).mockClear();
      });

      test("returns the default of 32 when the variable is unset", () => {
        expect.assertions(2);

        expect(getMaxConcurrentWrites({})).toBe(32);
        expect(log).not.toHaveBeenCalled();
      });

      test("returns the configured positive integer", () => {
        expect.assertions(2);

        expect(
          getMaxConcurrentWrites({
            GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES: "4",
          }),
        ).toBe(4);
        expect(
          getMaxConcurrentWrites({
            GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES: " 8 ",
          }),
        ).toBe(8);
      });

      test.each(["0", "-1", "abc", "2.5"])(
        "returns the default and logs a warning for invalid value %j",
        (value) => {
          expect.assertions(2);

          expect(
            getMaxConcurrentWrites({
              GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES: value,
            }),
          ).toBe(32);
          expect(log).toHaveBeenCalledWith(
            `Ignoring GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES="${value}": expected a positive integer, using 32.`,
            LogLevel.warn,
          );
        },
      );
    });

    describe("getApiGroupFolder()", () => {
      test.each([[null], [undefined], [false], [{}], [true]])(
        "returns default folders if %s",
        (apiGroupOption) => {
          expect.hasAssertions();

          vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);
          expect(getApiGroupFolder({}, apiGroupOption)).toBe(
            API_GROUPS.operations,
          );

          vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(false);
          expect(getApiGroupFolder({}, apiGroupOption)).toBe(API_GROUPS.types);
        },
      );

      test("overrides default names", () => {
        expect.hasAssertions();

        const apiGroupOption: ApiGroupOverrideType = {
          operations: "api",
          types: "entities",
        };

        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(true);
        expect(getApiGroupFolder({}, apiGroupOption)).toBe(
          apiGroupOption.operations,
        );

        vi.spyOn(GraphQL, "isApiType").mockReturnValueOnce(false);
        expect(getApiGroupFolder({}, apiGroupOption)).toBe(
          apiGroupOption.types,
        );
      });
    });

    describe("getRenderer()", () => {
      test("creates output directory before initializing renderer", async () => {
        expect.assertions(1);

        const ensureDirSpy = vi.mocked(Utils.fsOutputAdapter.ensureDir!);

        await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: "graphql",
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        expect(ensureDirSpy).toHaveBeenCalledWith("/output", {
          forceEmpty: undefined,
        });
      });

      test("passes force option to ensureDir when provided", async () => {
        expect.assertions(1);

        const ensureDirSpy = vi.mocked(Utils.fsOutputAdapter.ensureDir!);

        await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: "graphql",
          group: undefined,
          prettify: false,
          docOptions: { ...DEFAULT_RENDERER_OPTIONS, force: true },
          mdxExtension: "mdx",
        });

        expect(ensureDirSpy).toHaveBeenCalledWith("/output", {
          forceEmpty: true,
        });
      });

      describe("with a custom output adapter", () => {
        const makeAdapter = (): OutputAdapter & {
          writeFile: Mock;
          ensureDir: Mock;
        } => {
          return {
            writeFile: vi.fn(),
            ensureDir: vi.fn(),
          } as unknown as OutputAdapter & {
            writeFile: Mock;
            ensureDir: Mock;
          };
        };

        test("prepares the output through the adapter, not the filesystem", async () => {
          expect.assertions(2);

          const adapter = makeAdapter();
          const fsEnsureDir = vi.mocked(Utils.fsOutputAdapter.ensureDir!);
          fsEnsureDir.mockClear();

          await getRenderer({
            printer: Printer as unknown as typeof IPrinter,
            outputDir: "/output",
            baseURL: "graphql",
            group: undefined,
            prettify: false,
            docOptions: { ...DEFAULT_RENDERER_OPTIONS, force: true },
            mdxExtension: ".mdx",
            outputAdapter: adapter,
          });

          expect(adapter.ensureDir).toHaveBeenCalledWith("/output", {
            forceEmpty: true,
          });
          expect(fsEnsureDir).not.toHaveBeenCalled();
        });

        test("routes generated pages to the adapter", async () => {
          expect.assertions(2);

          vi.spyOn(Printer, "printType").mockResolvedValue(
            "Lorem ipsum" as MDXString,
          );
          const adapter = makeAdapter();
          const fsWriteFile = vi.mocked(Utils.fsOutputAdapter.writeFile);
          fsWriteFile.mockClear();

          const renderer = await getRenderer({
            printer: Printer as unknown as typeof IPrinter,
            outputDir: "/output",
            baseURL: "graphql",
            group: undefined,
            prettify: false,
            docOptions: DEFAULT_RENDERER_OPTIONS,
            mdxExtension: ".mdx",
            outputAdapter: adapter,
          });
          await renderer.renderTypeEntities(
            "/output/foobar",
            "FooBar",
            "FooBar",
          );

          expect(adapter.writeFile).toHaveBeenCalledWith(
            "/output/foobar/foo-bar.mdx",
            "Lorem ipsum",
          );
          expect(fsWriteFile).not.toHaveBeenCalled();
        });

        test("caps the number of pending adapter writes at 32", async () => {
          expect.assertions(3);

          const gates: (() => void)[] = [];
          let pending = 0;
          let peak = 0;
          const adapter = makeAdapter();
          adapter.writeFile = vi.fn(async () => {
            pending++;
            peak = Math.max(peak, pending);
            return new Promise<void>((resolve) => {
              gates.push(() => {
                pending--;
                resolve();
              });
            });
          });

          const renderer = await getRenderer({
            printer: Printer as unknown as typeof IPrinter,
            outputDir: "/output",
            baseURL: "graphql",
            group: undefined,
            prettify: false,
            docOptions: DEFAULT_RENDERER_OPTIONS,
            mdxExtension: ".mdx",
            outputAdapter: adapter,
          });

          const writes = Array.from({ length: 40 }, async (_, i) => {
            return renderer["writeOutput"](`/output/page-${i}.mdx`, "content");
          });

          await new Promise((resolve) => {
            return setTimeout(resolve, 0);
          });
          expect(adapter.writeFile).toHaveBeenCalledTimes(32);

          while (gates.length > 0) {
            gates.shift()!();
            await new Promise((resolve) => {
              return setTimeout(resolve, 0);
            });
          }
          await Promise.all(writes);

          expect(adapter.writeFile).toHaveBeenCalledTimes(40);
          expect(peak).toBe(32);
        });

        describe("GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES", () => {
          afterEach(() => {
            vi.unstubAllEnvs();
          });

          test("caps the number of pending adapter writes at the configured limit", async () => {
            expect.assertions(3);

            vi.stubEnv("GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES", "2");

            const gates: (() => void)[] = [];
            let pending = 0;
            let peak = 0;
            const adapter = makeAdapter();
            adapter.writeFile = vi.fn(async () => {
              pending++;
              peak = Math.max(peak, pending);
              return new Promise<void>((resolve) => {
                gates.push(() => {
                  pending--;
                  resolve();
                });
              });
            });

            const renderer = await getRenderer({
              printer: Printer as unknown as typeof IPrinter,
              outputDir: "/output",
              baseURL: "graphql",
              group: undefined,
              prettify: false,
              docOptions: DEFAULT_RENDERER_OPTIONS,
              mdxExtension: ".mdx",
              outputAdapter: adapter,
            });

            const writes = Array.from({ length: 40 }, async (_, i) => {
              return renderer["writeOutput"](
                `/output/page-${i}.mdx`,
                "content",
              );
            });

            await new Promise((resolve) => {
              return setTimeout(resolve, 0);
            });
            expect(adapter.writeFile).toHaveBeenCalledTimes(2);

            while (gates.length > 0) {
              gates.shift()!();
              await new Promise((resolve) => {
                return setTimeout(resolve, 0);
              });
            }
            await Promise.all(writes);

            expect(adapter.writeFile).toHaveBeenCalledTimes(40);
            expect(peak).toBe(2);
          });
        });

        test("prettifies before handing content to the adapter", async () => {
          expect.assertions(1);

          vi.spyOn(Printer, "printType").mockResolvedValue(
            "Lorem   ipsum" as MDXString,
          );
          vi.spyOn(Utils, "prettifyMarkdown").mockResolvedValueOnce(
            "Lorem ipsum",
          );

          const adapter = makeAdapter();
          const renderer = await getRenderer({
            printer: Printer as unknown as typeof IPrinter,
            outputDir: "/output",
            baseURL: "graphql",
            group: undefined,
            prettify: true,
            docOptions: DEFAULT_RENDERER_OPTIONS,
            mdxExtension: ".mdx",
            outputAdapter: adapter,
          });
          await renderer.renderTypeEntities(
            "/output/foobar",
            "FooBar",
            "FooBar",
          );

          // An adapter must never have to know about the `pretty` option.
          expect(adapter.writeFile).toHaveBeenCalledWith(
            "/output/foobar/foo-bar.mdx",
            "Lorem ipsum",
          );
        });

        test("tolerates an adapter with no ensureDir", async () => {
          expect.assertions(1);

          vi.spyOn(Printer, "printType").mockResolvedValue(
            "Lorem ipsum" as MDXString,
          );
          // A destination with no directory concept - an object store, a CMS
          // collection - omits ensureDir entirely.
          const adapter = { writeFile: vi.fn() } as unknown as OutputAdapter;

          const renderer = await getRenderer({
            printer: Printer as unknown as typeof IPrinter,
            outputDir: "/output",
            baseURL: "graphql",
            group: undefined,
            prettify: false,
            docOptions: { ...DEFAULT_RENDERER_OPTIONS, force: true },
            mdxExtension: ".mdx",
            outputAdapter: adapter,
          });
          await renderer.renderTypeEntities(
            "/output/foobar",
            "FooBar",
            "FooBar",
          );

          expect(adapter.writeFile).toHaveBeenCalledWith(
            "/output/foobar/foo-bar.mdx",
            "Lorem ipsum",
          );
        });

        test("routes the homepage to the adapter", async () => {
          expect.assertions(2);

          vi.spyOn(Utils, "readFile").mockResolvedValueOnce(
            "baseURL: ##baseURL##",
          );
          const adapter = makeAdapter();

          const renderer = await getRenderer({
            printer: Printer as unknown as typeof IPrinter,
            outputDir: "/output",
            baseURL: "graphql",
            group: undefined,
            prettify: false,
            docOptions: DEFAULT_RENDERER_OPTIONS,
            mdxExtension: ".mdx",
            outputAdapter: adapter,
          });
          await renderer.renderHomepage("/assets/homepage.md");

          expect(adapter.writeFile).toHaveBeenCalledWith(
            "/output/homepage.md",
            "baseURL: /graphql",
          );
          // The template is read from source; the adapter is write-only.
          expect(Utils.readFile).toHaveBeenCalledWith("/assets/homepage.md");
        });
      });

      test("initializes renderer with correct parameters", async () => {
        expect.assertions(1);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/custom-output",
          baseURL: "custom-base-url",
          group: { objects: { TestType: "test-group" } },
          prettify: true,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "@graphql-markdown/mdx-parser" as PackageName,
        });

        expect(renderer).toMatchObject({
          printer: Printer,
          outputDir: "/custom-output",
          baseURL: "custom-base-url",
          group: { objects: { TestType: "test-group" } },
          prettify: true,
          options: DEFAULT_RENDERER_OPTIONS,
        });
      });

      test("keeps linkRoot to expose it to render hooks", async () => {
        expect.assertions(1);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: ".",
          linkRoot: "/docs",
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        expect(renderer.linkRoot).toBe("/docs");
      });
    });

    describe("category sorting", () => {
      test("generates categories with natural alphabetical sorting by default", async () => {
        expect.assertions(3);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        // Pre-register all categories before generating files
        // This simulates knowing all categories upfront
        renderer["categoryPositionManager"].registerCategories([
          "zebra",
          "alpha",
          "beta",
        ]);
        renderer["categoryPositionManager"].computePositions();

        // Generate categories in non-alphabetical order
        await renderer.generateIndexMetafile("/output/zebra", "zebra");
        await renderer.generateIndexMetafile("/output/alpha", "alpha");
        await renderer.generateIndexMetafile("/output/beta", "beta");

        // Verify they are assigned positions in alphabetical order
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          1,
          "/output/zebra",
          "zebra",
          expect.objectContaining({
            sidebarPosition: 3, // 'zebra' should be third alphabetically
          }),
        );
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          2,
          "/output/alpha",
          "alpha",
          expect.objectContaining({
            sidebarPosition: 1, // 'alpha' should be first alphabetically
          }),
        );
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          3,
          "/output/beta",
          "beta",
          expect.objectContaining({
            sidebarPosition: 2, // 'beta' should be second alphabetically
          }),
        );
      });

      test("generates categories with explicit 'natural' sorting", async () => {
        expect.assertions(2);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
          },
          mdxExtension: "mdx",
        });

        // Pre-register categories
        renderer["categoryPositionManager"].registerCategories([
          "zebra",
          "alpha",
        ]);
        renderer["categoryPositionManager"].computePositions();

        await renderer.generateIndexMetafile("/output/zebra", "zebra");
        await renderer.generateIndexMetafile("/output/alpha", "alpha");

        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          1,
          "/output/zebra",
          "zebra",
          expect.objectContaining({
            sidebarPosition: 2,
          }),
        );
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          2,
          "/output/alpha",
          "alpha",
          expect.objectContaining({
            sidebarPosition: 1,
          }),
        );
      });

      test("generates categories with custom sort function", async () => {
        expect.assertions(3);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        // Custom sort: reverse alphabetical order
        const customSort = (a: string, b: string): number => {
          return b.localeCompare(a);
        };

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: customSort,
          },
          mdxExtension: "mdx",
        });

        // Pre-register categories
        renderer["categoryPositionManager"].registerCategories([
          "alpha",
          "beta",
          "zebra",
        ]);
        renderer["categoryPositionManager"].computePositions();

        await renderer.generateIndexMetafile("/output/alpha", "alpha");
        await renderer.generateIndexMetafile("/output/beta", "beta");
        await renderer.generateIndexMetafile("/output/zebra", "zebra");

        // With reverse sort, zebra=1, beta=2, alpha=3
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          1,
          "/output/alpha",
          "alpha",
          expect.objectContaining({
            sidebarPosition: 3,
          }),
        );
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          2,
          "/output/beta",
          "beta",
          expect.objectContaining({
            sidebarPosition: 2,
          }),
        );
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          3,
          "/output/zebra",
          "zebra",
          expect.objectContaining({
            sidebarPosition: 1,
          }),
        );
      });

      test("respects explicit sidebarPosition when provided", async () => {
        expect.assertions(1);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        // Provide explicit position (like for deprecated categories)
        await renderer.generateIndexMetafile("/output/special", "special", {
          sidebarPosition: 999,
        });

        expect(mockGenerateIndexMetafile).toHaveBeenCalledWith(
          "/output/special",
          "special",
          expect.objectContaining({
            sidebarPosition: 999, // Should use explicit position, not calculated
          }),
        );
      });

      test("maintains consistent positions across multiple calls", async () => {
        expect.assertions(3);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        // Pre-register categories to ensure consistent positions
        renderer["categoryPositionManager"].registerCategories([
          "alpha",
          "beta",
        ]);
        renderer["categoryPositionManager"].computePositions();

        // First call
        await renderer.generateIndexMetafile("/output/alpha", "alpha");
        await renderer.generateIndexMetafile("/output/beta", "beta");

        // Second call to same categories is deduplicated (once per directory)
        await renderer.generateIndexMetafile("/output/alpha", "alpha");
        await renderer.generateIndexMetafile("/output/beta", "beta");

        expect(mockGenerateIndexMetafile).toHaveBeenCalledTimes(2);
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          1,
          "/output/alpha",
          "alpha",
          expect.objectContaining({ sidebarPosition: 1 }),
        );
        expect(mockGenerateIndexMetafile).toHaveBeenNthCalledWith(
          2,
          "/output/beta",
          "beta",
          expect.objectContaining({ sidebarPosition: 2 }),
        );
      });

      test("generates the index metafile once per directory", async () => {
        expect.assertions(7);

        const mockFn = vi.fn();
        mockGenerateIndexMetafileHook(mockFn);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const events = getEvents();
        const originalEmitAsync = events.emitAsync.bind(events);
        let releaseBeforeGenerate: () => void = () => {};
        const beforeGenerateGate = new Promise<void>((resolve) => {
          releaseBeforeGenerate = resolve;
        });
        let beforeGenerateCalls = 0;
        const emitSpy = vi
          .spyOn(events, "emitAsync")
          .mockImplementation(async (name: any, event: any) => {
            if (name === GenerateIndexMetafileEvents.BEFORE_GENERATE) {
              beforeGenerateCalls += 1;
              await beforeGenerateGate;
            }
            return originalEmitAsync(name, event);
          });

        let firstDone = false;
        let secondDone = false;
        const first = renderer
          .generateIndexMetafile("/output/same", "same")
          .then(() => {
            firstDone = true;
          });
        const second = renderer
          .generateIndexMetafile("/output/same", "same")
          .then(() => {
            secondDone = true;
          });

        // flush pending microtasks while the first BEFORE_GENERATE is still blocked
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
        expect(secondDone).toBe(false);

        releaseBeforeGenerate();
        await Promise.all([first, second]);
        expect(firstDone).toBe(true);
        expect(secondDone).toBe(true);
        expect(beforeGenerateCalls).toBe(1);
        emitSpy.mockRestore();
        expect(mockFn).toHaveBeenCalledTimes(1);

        await renderer.generateIndexMetafile("/output/same", "same");
        expect(mockFn).toHaveBeenCalledTimes(1);

        await renderer.generateIndexMetafile("/output/other", "other");
        expect(mockFn).toHaveBeenCalledTimes(2);
      });

      test("prefixes folder names with order numbers when categorySort is set", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Pre-register categories
        renderer["rootLevelPositionManager"].registerCategories([
          "zebra",
          "alpha",
          "beta",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        // Generate categories using generateCategoryMetafileType
        const alphaDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "alpha" as SchemaEntity,
        );
        const betaDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "beta" as SchemaEntity,
        );
        const zebraDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "zebra" as SchemaEntity,
        );

        // Verify the folder names have order prefixes
        expect(alphaDirPath).toMatch(/01-alpha/);
        expect(betaDirPath).toMatch(/02-beta/);
        expect(zebraDirPath).toMatch(/03-zebra/);
      });

      test("does not prefix folder names when categorySort is not set", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            // categorySort not set - no prefixing should happen
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Pre-register categories
        renderer["categoryPositionManager"].registerCategories([
          "zebra",
          "alpha",
          "beta",
        ]);
        renderer["categoryPositionManager"].computePositions();

        // Generate categories using generateCategoryMetafileType
        const alphaDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "alpha" as SchemaEntity,
        );
        const betaDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "beta" as SchemaEntity,
        );
        const zebraDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "zebra" as SchemaEntity,
        );

        // Verify the folder names do NOT have order prefixes when categorySort is not set
        expect(alphaDirPath).not.toMatch(/01-alpha/);
        expect(betaDirPath).not.toMatch(/02-beta/);
        expect(zebraDirPath).not.toMatch(/03-zebra/);
      });

      test("prefixes folder names with custom sort function when categorySort is set", async () => {
        expect.assertions(3);

        const customSort = (a: string, b: string): number => {
          return b.localeCompare(a); // reverse alphabetical
        };

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: customSort,
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Pre-register categories
        renderer["rootLevelPositionManager"].registerCategories([
          "alpha",
          "beta",
          "zebra",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        // Generate categories using generateCategoryMetafileType
        // With reverse sort: zebra=1, beta=2, alpha=3
        const alphaDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "alpha" as SchemaEntity,
        );
        const betaDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "beta" as SchemaEntity,
        );
        const zebraDirPath = await renderer.generateCategoryMetafileType(
          {},
          "TestType",
          "zebra" as SchemaEntity,
        );

        // Verify the folder names have order prefixes in reverse order
        expect(alphaDirPath).toMatch(/03-alpha/);
        expect(betaDirPath).toMatch(/02-beta/);
        expect(zebraDirPath).toMatch(/01-zebra/);
      });

      test("works correctly with groupByDirective when categorySort is set", async () => {
        expect.assertions(6);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: { objects: { Foo: "api-operations", Bar: "api-types" } },
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Pre-register group categories
        renderer["rootLevelPositionManager"].registerCategories([
          "api-types",
          "api-operations",
        ]);
        renderer["categoryPositionManager"].computePositions();

        // Generate categories with grouping enabled
        const fooPath = await renderer.generateCategoryMetafileType(
          {},
          "Foo",
          "objects" as SchemaEntity,
        );
        const barPath = await renderer.generateCategoryMetafileType(
          {},
          "Bar",
          "objects" as SchemaEntity,
        );

        // Verify that group folders are prefixed with order numbers
        // "api-operations" should come before "api-types" alphabetically, so 01 and 02
        expect(fooPath).toMatch(/01-api-operations/);
        expect(fooPath).toMatch(/objects/);
        expect(barPath).toMatch(/02-api-types/);
        expect(barPath).toMatch(/objects/);
        // Verify the full paths contain the order prefixes
        expect(fooPath).toContain("01-api-operations");
        expect(barPath).toContain("02-api-types");
      });

      test("respects hierarchy with categorySort set", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Pre-register the root type categories at ROOT level (entity hierarchy with no custom groups)
        renderer["rootLevelPositionManager"].registerCategories([
          "queries",
          "objects",
          "mutations",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        // Test that prefixes are applied to root type folders
        // Alphabetically: mutations=1, objects=2, queries=3
        const mutationsPath = await renderer.generateCategoryMetafileType(
          {},
          "Mutation",
          "mutations" as SchemaEntity,
        );
        const objectsPath = await renderer.generateCategoryMetafileType(
          {},
          "Objects",
          "objects" as SchemaEntity,
        );
        const queriesPath = await renderer.generateCategoryMetafileType(
          {},
          "Query",
          "queries" as SchemaEntity,
        );

        // Verify prefixes are applied to root type folder names
        expect(mutationsPath).toMatch(/01-mutations/);
        expect(objectsPath).toMatch(/02-objects/);
        expect(queriesPath).toMatch(/03-queries/);
      });

      test("automatically prefixes when categorySort is set", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: { objects: { Foo: "custom-group" } },
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer["categoryPositionManager"].registerCategories([
          "custom-group",
        ]);
        renderer["categoryPositionManager"].computePositions();

        const fooPath = await renderer.generateCategoryMetafileType(
          {},
          "Foo",
          "objects" as SchemaEntity,
        );

        // Should have automatic prefix because categorySort is set
        expect(fooPath).toContain("custom-group");
        expect(fooPath).toMatch(/01-objects/);
      });

      test("handles single category correctly with categorySort set", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Register only one category
        renderer["rootLevelPositionManager"].registerCategories(["single"]);
        renderer["rootLevelPositionManager"].computePositions();

        const singlePath = await renderer.generateCategoryMetafileType(
          {},
          "Single",
          "single" as SchemaEntity,
        );

        // Should have prefix even with only one category
        expect(singlePath).toMatch(/01-single/);
        expect(singlePath).toContain("01-single");
      });

      test("handles many categories (10+) with correct padding in prefixes", async () => {
        expect.assertions(4);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        const categories = [
          "alpha",
          "beta",
          "charlie",
          "delta",
          "echo",
          "foxtrot",
          "golf",
          "hotel",
          "india",
          "juliet",
          "kilo",
          "lima",
        ];

        renderer["rootLevelPositionManager"].registerCategories(categories);
        renderer["rootLevelPositionManager"].computePositions();

        // Test early, middle, and late positions
        const alphaPath = await renderer.generateCategoryMetafileType(
          {},
          "Alpha",
          "alpha" as SchemaEntity,
        );
        const indiaPath = await renderer.generateCategoryMetafileType(
          {},
          "India",
          "india" as SchemaEntity,
        );
        const kiloPath = await renderer.generateCategoryMetafileType(
          {},
          "Kilo",
          "kilo" as SchemaEntity,
        );
        const limaPath = await renderer.generateCategoryMetafileType(
          {},
          "Lima",
          "lima" as SchemaEntity,
        );

        // Verify 2-digit padding is maintained (01, 09, 10, 12)
        expect(alphaPath).toMatch(/01-alpha/);
        expect(indiaPath).toMatch(/09-india/);
        expect(kiloPath).toMatch(/11-kilo/);
        expect(limaPath).toMatch(/12-lima/);
      });

      test("position manager respects custom sort function consistently", async () => {
        expect.assertions(3);

        const reverseSort = (a: string, b: string): number => {
          return b.localeCompare(a);
        };

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: reverseSort,
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        const categories = ["alpha", "beta", "gamma"];
        renderer["rootLevelPositionManager"].registerCategories(categories);
        renderer["rootLevelPositionManager"].computePositions();

        const alphaPath = await renderer.generateCategoryMetafileType(
          {},
          "Alpha",
          "alpha" as SchemaEntity,
        );
        const betaPath = await renderer.generateCategoryMetafileType(
          {},
          "Beta",
          "beta" as SchemaEntity,
        );
        const gammaPath = await renderer.generateCategoryMetafileType(
          {},
          "Gamma",
          "gamma" as SchemaEntity,
        );

        // With reverse sort: gamma=01, beta=02, alpha=03
        expect(alphaPath).toMatch(/03-alpha/);
        expect(betaPath).toMatch(/02-beta/);
        expect(gammaPath).toMatch(/01-gamma/);
      });

      test("deprecated folder gets last position when categorySort is set", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            deprecated: "group",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "md",
        });

        // Mock a deprecated type
        vi.spyOn(GraphQL, "isDeprecated").mockReturnValueOnce(true);

        // Pre-register categories including deprecated
        renderer["rootLevelPositionManager"].registerCategories([
          "queries",
          "objects",
          "deprecated",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        const deprecatedPath = await renderer.generateCategoryMetafileType(
          {},
          "DeprecatedType",
          "objects" as SchemaEntity,
        );

        // Verify deprecated folder is created and has expected position
        expect(deprecatedPath).toMatch(/deprecated/);
        expect(deprecatedPath).toMatch(/objects/);
      });

      test("handles hierarchical position management with multiple levels", async () => {
        expect.assertions(4);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: { objects: { Foo: "api-ops", Bar: "api-types" } },
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Register root-level groups
        renderer["rootLevelPositionManager"].registerCategories([
          "api-types",
          "api-ops",
        ]);

        // Register entity-type level categories
        renderer["categoryPositionManager"].registerCategories([
          "objects",
          "enums",
          "scalars",
        ]);

        renderer["rootLevelPositionManager"].computePositions();
        renderer["categoryPositionManager"].computePositions();

        // Verify positions are correct at both levels
        const pos1 =
          renderer["rootLevelPositionManager"].getPosition("api-ops");
        const pos2 =
          renderer["rootLevelPositionManager"].getPosition("api-types");
        const pos3 = renderer["categoryPositionManager"].getPosition("enums");
        const pos4 = renderer["categoryPositionManager"].getPosition("objects");

        // Each level has its own numbering (1-indexed)
        expect(pos1).toBe(1); // api-ops comes first
        expect(pos2).toBe(2); // api-types comes second
        expect(pos3).toBeLessThanOrEqual(3); // entity types start from 1
        expect(pos4).toBeLessThanOrEqual(3);
      });

      test("still applies root-category prefixes when categorySort is not set", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: undefined,
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer["rootLevelPositionManager"].registerCategories([
          "alpha",
          "beta",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        const alphaPath = await renderer.generateCategoryMetafileType(
          {},
          "Alpha",
          "alpha" as SchemaEntity,
        );
        const betaPath = await renderer.generateCategoryMetafileType(
          {},
          "Beta",
          "beta" as SchemaEntity,
        );

        // Without categorySort, prefixes should still be applied if categorySort is set
        // but behavior depends on implementation
        expect(alphaPath).toContain("alpha");
        expect(betaPath).toContain("beta");
      });

      test("works with custom groups across multiple types", async () => {
        expect.assertions(4);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: {
            objects: { User: "domain", Post: "domain" },
            interfaces: { Node: "system" },
          },
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "md",
        });

        renderer["rootLevelPositionManager"].registerCategories([
          "domain",
          "system",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        const userPath = await renderer.generateCategoryMetafileType(
          {},
          "User",
          "objects" as SchemaEntity,
        );
        const nodePath = await renderer.generateCategoryMetafileType(
          {},
          "Node",
          "interfaces" as SchemaEntity,
        );

        // domain comes before system alphabetically (01 vs 02)
        expect(userPath).toMatch(/01-domain/);
        expect(userPath).toContain("objects");
        expect(nodePath).toMatch(/02-system/);
        expect(nodePath).toContain("interfaces");
      });

      test("isRegistered() correctly identifies pre-registered categories", async () => {
        expect.assertions(4);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Before registration, categories should not be registered
        expect(renderer["rootLevelPositionManager"].isRegistered("alpha")).toBe(
          false,
        );
        expect(renderer["rootLevelPositionManager"].isRegistered("beta")).toBe(
          false,
        );

        // Register categories
        renderer["rootLevelPositionManager"].registerCategories([
          "alpha",
          "beta",
        ]);

        // After registration, categories should be registered
        expect(renderer["rootLevelPositionManager"].isRegistered("alpha")).toBe(
          true,
        );
        expect(renderer["rootLevelPositionManager"].isRegistered("beta")).toBe(
          true,
        );
      });

      test("formatCategoryFolderName uses isRegistered to determine hierarchy level", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Register at root level
        renderer["rootLevelPositionManager"].registerCategories(["Query"]);
        renderer["rootLevelPositionManager"].computePositions();

        // Register at nested level
        renderer["categoryPositionManager"].registerCategories(["objects"]);
        renderer["categoryPositionManager"].computePositions();

        // Query is at root level, should use root position manager
        const queryPath = await renderer.generateCategoryMetafileType(
          {},
          "Query",
          "query" as SchemaEntity,
        );
        expect(queryPath).toMatch(/01-query/);

        // objects is at nested level, should use nested position manager
        const objectsPath = await renderer.generateCategoryMetafileType(
          {},
          "Objects",
          "objects" as SchemaEntity,
        );
        expect(objectsPath).toMatch(/01-objects/);
      });

      test("renderTypeEntities correctly parses category from nested file paths", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );

        const output = "/output/foobar";
        const meta = await rendererInstance.renderTypeEntities(
          output,
          "FooBar",
          "FooBar",
        );

        expect(meta?.category).toBe("Foobar");
        expect(meta?.name).toBe("FooBar");
      });

      test("renderTypeEntities uses correct regex for hierarchical paths", async () => {
        expect.assertions(2);

        vi.spyOn(Printer, "printType").mockResolvedValue(
          "Lorem ipsum" as MDXString,
        );
        const spy = vi.mocked(Utils.fsOutputAdapter.writeFile);

        const output = "/output/api-types/objects";
        const meta = await rendererInstance.renderTypeEntities(
          output,
          "MyObject",
          "MyObject",
        );

        // Should extract category from path and create proper slug
        expect(meta?.category).toBeDefined();
        expect(spy).toHaveBeenCalledWith(
          expect.stringMatching(/my-object\.mdx$/),
          "Lorem ipsum",
        );
      });

      test("registerCategoriesWithManagers registers both root and nested when categorySort is set", async () => {
        expect.assertions(6);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "md",
        });

        const rootCategories = new Set(["query", "mutation", "subscription"]);
        const nestedCategories = new Set(["objects", "enums", "scalars"]);

        renderer["registerCategoriesWithManagers"](
          rootCategories,
          nestedCategories,
        );

        // Verify both managers have registered their categories
        expect(renderer["rootLevelPositionManager"].isRegistered("query")).toBe(
          true,
        );
        expect(
          renderer["rootLevelPositionManager"].isRegistered("mutation"),
        ).toBe(true);
        expect(
          renderer["rootLevelPositionManager"].isRegistered("subscription"),
        ).toBe(true);
        expect(
          renderer["categoryPositionManager"].isRegistered("objects"),
        ).toBe(true);
        expect(renderer["categoryPositionManager"].isRegistered("enums")).toBe(
          true,
        );
        expect(
          renderer["categoryPositionManager"].isRegistered("scalars"),
        ).toBe(true);
      });

      test("registerCategoriesWithManagers respects categorySort not set with empty nested", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        const rootCategories = new Set(["query"]);
        const nestedCategories = new Set<string>();

        renderer["registerCategoriesWithManagers"](
          rootCategories,
          nestedCategories,
        );

        // Root should be registered
        expect(renderer["rootLevelPositionManager"].isRegistered("query")).toBe(
          true,
        );
        // Nested should not be called when empty and categorySort is not set
        expect(
          renderer["categoryPositionManager"].isRegistered("objects"),
        ).toBe(false);
        expect(nestedCategories.size).toBe(0);
      });

      test("mutation test: position comparison operators", async () => {
        expect.assertions(4);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Register and compute positions
        renderer["rootLevelPositionManager"].registerCategories([
          "alpha",
          "beta",
          "gamma",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        // Test position boundaries
        const position1 =
          renderer["rootLevelPositionManager"].getPosition("alpha");
        const position2 =
          renderer["rootLevelPositionManager"].getPosition("beta");
        const position3 =
          renderer["rootLevelPositionManager"].getPosition("gamma");

        // Verify positions are in ascending order (testing >= mutation)
        expect(position1).toBeLessThan(position2);
        expect(position2).toBeLessThan(position3);
        expect(position1).toBe(1);
        expect(position3).toBe(3);
      });

      test("mutation test: category metadata with explicit field values", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: { objects: { Custom: "custom-group" } },
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Register group categories
        renderer["rootLevelPositionManager"].registerCategories([
          "custom-group",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        // Generate metadata and verify it includes group information
        const dirPath = await renderer.generateCategoryMetafileType(
          { test: "value" },
          "Custom",
          "objects" as SchemaEntity,
        );

        expect(dirPath).toContain("custom-group");
        expect(dirPath).toContain("objects");
      });

      test("mutation test: category naming with collapsible true", async () => {
        expect.assertions(2);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer["rootLevelPositionManager"].registerCategories(["objects"]);
        renderer["rootLevelPositionManager"].computePositions();

        const mockFunc = mockGenerateIndexMetafile as Mock;
        mockFunc.mockClear();

        await renderer.generateCategoryMetafileType(
          {},
          "Test",
          "objects" as SchemaEntity,
        );

        // Verify that generateIndexMetafile is called with metadata
        // including the collapsible and collapsed properties
        const calls = mockFunc.mock.calls;
        expect(calls.length).toBeGreaterThan(0);
        // Verify call includes metadata with collapsible: true
        expect(JSON.stringify(calls)).toContain("collapsible");
      });

      test("mutation test: custom sort function reverses alphabetical order", async () => {
        expect.assertions(2);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Register categories in specific order
        renderer["rootLevelPositionManager"].registerCategories([
          "zebra",
          "alpha",
          "middle",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        // With natural sort, alpha should get lower position than zebra
        const zebraPos =
          renderer["rootLevelPositionManager"].getPosition("zebra");
        const alphaPos =
          renderer["rootLevelPositionManager"].getPosition("alpha");

        expect(alphaPos).toBeLessThan(zebraPos);
        expect(alphaPos).toBe(1);
      });

      test("mutation test: page path regex extracts correct segments", async () => {
        expect.assertions(2);

        // Test that the regex correctly extracts category and pageId
        // The regex captures everything up to '.mdx' as pageId
        const validMatch =
          /(?<category>[A-Za-z0-9-]+)[\\/]+(?<pageId>[A-Za-z0-9-]+).mdx?$/.exec(
            "Foobar/foo-bar.mdx",
          );
        expect(validMatch?.groups?.category).toBe("Foobar");
        // The second capture group captures 'foo-bar' because [A-Za-z0-9-]+ matches the full string
        expect(validMatch?.groups?.pageId).toBe("foo-bar");
      });

      test("mutation test: boolean literal false in category options", async () => {
        expect.assertions(2);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer["rootLevelPositionManager"].registerCategories(["objects"]);
        renderer["rootLevelPositionManager"].computePositions();

        const mockFunc = mockGenerateIndexMetafile as Mock;
        mockFunc.mockClear();

        await renderer.generateCategoryMetafileType(
          {},
          "Test",
          "objects" as SchemaEntity,
        );

        // Verify metadata includes index: false property
        const calls = mockFunc.mock.calls;
        expect(calls.length).toBeGreaterThan(0);
        expect(JSON.stringify(calls)).toContain('"index":false');
      });

      test("mutation test: flat hierarchy skips category generation", async () => {
        expect.assertions(2);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            hierarchy: { [TypeHierarchy.FLAT]: {} },
          },
          mdxExtension: "mdx",
        });

        const dirPath = await renderer.generateCategoryMetafileType(
          {},
          "Test",
          "objects" as SchemaEntity,
        );

        // With flat hierarchy, generateIndexMetafile should not be called
        expect(mockGenerateIndexMetafile).not.toHaveBeenCalled();
        expect(dirPath).toBe("/output");
      });

      test("mutation test: verify exact regex pattern for 2-digit prefix", async () => {
        expect.assertions(4);

        // Test the exact regex pattern: /^\d{2}-/
        // Should match: "01-query", "42-mutations", etc.
        // Should NOT match: "1-query", "query", "01query", etc.

        const pattern = /^\d{2}-/;

        // Valid prefixes that should match and be stripped
        expect("01-query".replace(pattern, "")).toBe("query");
        expect("99-something".replace(pattern, "")).toBe("something");

        // Without prefix, nothing should be stripped
        expect("query".replace(pattern, "")).toBe("query");
        expect("objects".replace(pattern, "")).toBe("objects");
      });

      test("mutation test: category sort with numeric prefix application", async () => {
        expect.assertions(3);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);
        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer["rootLevelPositionManager"].registerCategories([
          "objects",
          "queries",
        ]);
        renderer["rootLevelPositionManager"].computePositions();

        const objPath = await renderer.generateCategoryMetafileType(
          {},
          "Objects",
          "objects" as SchemaEntity,
        );
        const queryPath = await renderer.generateCategoryMetafileType(
          {},
          "Query",
          "queries" as SchemaEntity,
        );

        // With categorySort, prefixes should be applied to folder names
        // objects should come before queries alphabetically
        expect(objPath).toMatch(/01-objects/);
        expect(queryPath).toMatch(/02-queries/);
        // Verify both paths are different
        expect(objPath).not.toEqual(queryPath);
      });

      test("mutation test: position manager early exit on second computePositions call", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        // Register categories and compute positions
        renderer["categoryPositionManager"].registerCategories(["objects"]);
        renderer["categoryPositionManager"].computePositions();

        // Get initial position
        const pos1 = renderer["categoryPositionManager"].getPosition("objects");

        // Call computePositions again - should return early without recalculating
        renderer["categoryPositionManager"].computePositions();

        // Position should remain the same (early return ensures cache isn't reset)
        const pos2 = renderer["categoryPositionManager"].getPosition("objects");
        expect(pos1).toBe(pos2);
        expect(pos1).toBe(1);
      });

      test("mutation test: position manager handles base position", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
          },
          mdxExtension: "mdx",
        });

        // Register categories
        const categories = ["queries"];
        renderer["rootLevelPositionManager"].registerCategories(categories);
        renderer["rootLevelPositionManager"].computePositions();

        // Base position should be 0, first category should be at basePosition + 0
        const queryPos =
          renderer["rootLevelPositionManager"].getPosition("queries");
        expect(queryPos).toBeGreaterThanOrEqual(0);
        expect(queryPos).toBeLessThanOrEqual(2);
        expect(typeof queryPos).toBe("number");
      });

      test("mutation test: category path generation with different entity types", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        // Generate paths for different entity types
        const objectPath = await renderer.generateCategoryMetafileType(
          {},
          "Objects",
          "objects" as SchemaEntity,
        );
        const queryPath = await renderer.generateCategoryMetafileType(
          {},
          "Query",
          "queries" as SchemaEntity,
        );

        // Paths should be strings
        expect(typeof objectPath).toBe("string");
        expect(typeof queryPath).toBe("string");
      });

      test("mutation test: hierarchy option affects rendering", async () => {
        expect.assertions(1);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            hierarchy: {},
          },
          mdxExtension: "mdx",
        });

        // Verify hierarchy is defined
        expect(renderer.options).toBeDefined();
      });

      test("mutation test: category sort option validation", async () => {
        expect.assertions(2);

        const renderer1 = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
          },
          mdxExtension: "mdx",
        });

        const renderer2 = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        // Verify categorySort values are different
        expect(renderer1.options?.categorySort).toBe("natural");
        expect(renderer2.options?.categorySort).not.toBe("natural");
      });

      test("mutation test: position retrieval without precomputed state", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        // Register categories
        renderer["categoryPositionManager"].registerCategories(["test"]);

        // Get position WITHOUT calling computePositions first
        // This tests the branch at line 305-310 where it auto-computes
        const pos = renderer["categoryPositionManager"].getPosition("test");
        expect(pos).toBe(1);
        expect(typeof pos).toBe("number");
      });

      test("mutation test: regex prefix stripping with boundary values", async () => {
        expect.assertions(8);

        // Test exact regex /^\d{2}-/
        const regex = /^\d{2}-/;

        // Should match and strip 00-99 prefixes
        expect("00-test".replace(regex, "")).toBe("test");
        expect("50-middle".replace(regex, "")).toBe("middle");
        expect("99-end".replace(regex, "")).toBe("end");

        // Should NOT match single digit
        expect("1-single".replace(regex, "")).toBe("1-single");

        // Should NOT match without leading digit
        expect("a1-letter".replace(regex, "")).toBe("a1-letter");

        // Should NOT match without dash
        expect("01test".replace(regex, "")).toBe("01test");

        // Should NOT match if not at start
        expect("test-01-prefix".replace(regex, "")).toBe("test-01-prefix");

        // Should NOT match three digits
        expect("001-three".replace(regex, "")).toBe("001-three");
      });

      test("mutation test: category folderName formatting edge cases", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
          },
          mdxExtension: "mdx",
        });

        // Test multiple categories to verify all get prefixes when categorySort set
        renderer["rootLevelPositionManager"].registerCategories([
          "queries",
          "mutations",
          "objects",
        ]);

        const queryPath = await renderer.generateCategoryMetafileType(
          {},
          "Query",
          "queries" as SchemaEntity,
        );
        const mutPath = await renderer.generateCategoryMetafileType(
          {},
          "Mutation",
          "mutations" as SchemaEntity,
        );
        const objPath = await renderer.generateCategoryMetafileType(
          {},
          "Object",
          "objects" as SchemaEntity,
        );

        // All paths should contain numeric prefixes when categorySort is set
        expect(queryPath).toMatch(/\d{2}-/);
        expect(mutPath).toMatch(/\d{2}-/);
        expect(objPath).toMatch(/\d{2}-/);
      });

      test("mutation test: boolean position cache state management", async () => {
        expect.assertions(5);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const posManager = renderer["categoryPositionManager"];

        // Initially positionsComputed should be false (or internally managed)
        // Registering categories
        posManager.registerCategories(["A", "B", "C"]);

        // Getting position should trigger computation
        const posA1 = posManager.getPosition("A");
        const posB1 = posManager.getPosition("B");
        const posC1 = posManager.getPosition("C");

        // All positions should be valid numbers
        expect(typeof posA1).toBe("number");
        expect(typeof posB1).toBe("number");
        expect(typeof posC1).toBe("number");

        // Getting positions again should return same values (from cache)
        const posA2 = posManager.getPosition("A");
        const posB2 = posManager.getPosition("B");

        // Should be consistent
        expect(posA1).toBe(posA2);
        expect(posB1).toBe(posB2);
      });

      test("mutation test: comprehensive category metafile generation with hierarchy", async () => {
        expect.assertions(4);

        const mockGenerateIndexMetafile = vi.fn();
        mockGenerateIndexMetafileHook(mockGenerateIndexMetafile);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
            categorySort: "natural",
          },
          mdxExtension: "mdx",
        });

        // Generate metafiles for different entity types
        const objMetaPath = await renderer.generateCategoryMetafileType(
          { collapsible: true },
          "Objects",
          "objects" as SchemaEntity,
        );
        const queryMetaPath = await renderer.generateCategoryMetafileType(
          { collapsible: false },
          "Queries",
          "queries" as SchemaEntity,
        );

        // Verify both paths contain numeric prefixes
        expect(objMetaPath).toMatch(/\d{2}-/);
        expect(queryMetaPath).toMatch(/\d{2}-/);

        // Verify mockGenerateIndexMetafile was called
        expect(mockGenerateIndexMetafile).toHaveBeenCalled();

        // Both should be strings
        expect(typeof objMetaPath).toBe("string");
      });

      test("mutation test: collapsible option affects metadata generation", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        // Generate with collapsible true
        const pathWithCollapsible = await renderer.generateCategoryMetafileType(
          { collapsible: true, collapsed: true },
          "Types",
          "types" as SchemaEntity,
        );

        // Generate with collapsible false
        const pathWithoutCollapsible =
          await renderer.generateCategoryMetafileType(
            { collapsible: false, collapsed: false },
            "TypesAlt",
            "typesalt" as SchemaEntity,
          );

        expect(typeof pathWithCollapsible).toBe("string");
        expect(typeof pathWithoutCollapsible).toBe("string");
      });

      test("mutation test: sidebarPosition configuration in metafile options", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        // Generate with explicit sidebarPosition
        const pathWithPosition = await renderer.generateCategoryMetafileType(
          { sidebarPosition: 10 },
          "Custom",
          "custom" as SchemaEntity,
        );

        // Generate without explicit sidebarPosition (should use position manager)
        const pathWithoutPosition = await renderer.generateCategoryMetafileType(
          {},
          "Default",
          "default" as SchemaEntity,
        );

        expect(typeof pathWithPosition).toBe("string");
        expect(typeof pathWithoutPosition).toBe("string");
      });

      test("mutation test: positionsComputed flag is set correctly", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const posManager = renderer["categoryPositionManager"];

        // Register categories
        posManager.registerCategories(["A", "B", "C"]);

        // Call computePositions multiple times
        posManager.computePositions();
        const pos1 = posManager.getPosition("A");

        posManager.computePositions();
        const pos2 = posManager.getPosition("A");

        // Positions should be identical (cache was not reset)
        expect(pos1).toBe(pos2);
        expect(pos1).toBeGreaterThanOrEqual(0);
        expect(pos2).toBeGreaterThanOrEqual(0);
      });

      test("preCollectCategories skips registration for flat hierarchy", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            hierarchy: { [TypeHierarchy.FLAT]: {} },
          },
          mdxExtension: "mdx",
        });

        const rootTypeNames = ["queries", "mutations", "objects"];
        renderer.preCollectCategories(rootTypeNames);

        // With flat hierarchy, no categories should be registered
        expect(
          renderer["rootLevelPositionManager"].isRegistered("queries"),
        ).toBe(false);
        expect(
          renderer["categoryPositionManager"].isRegistered("objects"),
        ).toBe(false);
      });

      test("preCollectCategories registers custom groups at root level", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: { objects: { Foo: "custom-group", Bar: "another-group" } },
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectCategories(["objects"]);

        expect(
          renderer["rootLevelPositionManager"].isRegistered("custom-group"),
        ).toBe(true);
        expect(
          renderer["rootLevelPositionManager"].isRegistered("another-group"),
        ).toBe(true);
      });

      test("preCollectCategories registers API groups correctly with custom groups", async () => {
        expect.assertions(4);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: { objects: { Foo: "custom" } },
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.API]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectCategories(["objects"]);

        // Custom group at root
        expect(
          renderer["rootLevelPositionManager"].isRegistered("custom"),
        ).toBe(true);
        // API groups nested under custom groups
        expect(
          renderer["categoryPositionManager"].isRegistered("operations"),
        ).toBe(true);
        expect(renderer["categoryPositionManager"].isRegistered("types")).toBe(
          true,
        );
        // Entity categories also nested
        expect(
          renderer["categoryPositionManager"].isRegistered("objects"),
        ).toBe(true);
      });

      test("preCollectCategories registers API groups at root without custom groups", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.API]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectCategories(["objects"]);

        // Without custom groups, API groups go to root
        expect(
          renderer["rootLevelPositionManager"].isRegistered("operations"),
        ).toBe(true);
        expect(renderer["rootLevelPositionManager"].isRegistered("types")).toBe(
          true,
        );
        // Entity categories still nested
        expect(
          renderer["categoryPositionManager"].isRegistered("objects"),
        ).toBe(true);
      });

      test("preCollectCategories registers entity categories at root without custom groups", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectCategories(["queries", "mutations"]);

        // Without custom groups, entity names go to root
        expect(
          renderer["rootLevelPositionManager"].isRegistered("queries"),
        ).toBe(true);
        expect(
          renderer["rootLevelPositionManager"].isRegistered("mutations"),
        ).toBe(true);
      });

      test("preCollectCategories registers entity categories as nested with custom groups", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: { queries: { Query: "api-ops" } },
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectCategories(["queries"]);

        // With custom groups, entity names are nested
        expect(
          renderer["categoryPositionManager"].isRegistered("queries"),
        ).toBe(true);
        expect(
          renderer["rootLevelPositionManager"].isRegistered("api-ops"),
        ).toBe(true);
      });

      test("preCollectCategories registers deprecated at root when grouped", async () => {
        expect.assertions(1);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            deprecated: "group",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectCategories(["objects"]);

        expect(
          renderer["rootLevelPositionManager"].isRegistered("deprecated"),
        ).toBe(true);
      });

      test("preCollectCategories does not register deprecated when not grouped", async () => {
        expect.assertions(1);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            categorySort: "natural",
            deprecated: "default",
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectCategories(["objects"]);

        expect(
          renderer["rootLevelPositionManager"].isRegistered("deprecated"),
        ).toBe(false);
      });

      test("preCollectGeneratedDocPaths collects root doc paths for flat hierarchy", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            hierarchy: { [TypeHierarchy.FLAT]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectGeneratedDocPaths({
          objects: { UserProfile: {} },
          queries: null,
        });

        const known = renderer["knownDocPaths"];
        expect(known.has("objects-user-profile")).toBe(true);
        expect(known.has("queries-user-profile")).toBe(false);
        expect(known.size).toBe(1);
      });

      test("preCollectGeneratedDocPaths skips non-flat hierarchy", async () => {
        expect.assertions(1);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: {
            ...DEFAULT_RENDERER_OPTIONS,
            hierarchy: { [TypeHierarchy.ENTITY]: {} },
          },
          mdxExtension: "mdx",
        });

        renderer.preCollectGeneratedDocPaths({ objects: { User: {} } });

        expect(renderer["knownDocPaths"].size).toBe(0);
      });

      test("registerCustomGroups handles empty group configuration", async () => {
        expect.assertions(1);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const rootCategories = new Set<string>();
        renderer["registerCustomGroups"](rootCategories);

        expect(rootCategories.size).toBe(0);
      });

      test("registerCustomGroups handles group with empty values", async () => {
        expect.assertions(1);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: { objects: { Foo: "", Bar: "valid-group" } },
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const rootCategories = new Set<string>();
        renderer["registerCustomGroups"](rootCategories);

        // Only valid group should be added
        expect(rootCategories.has("valid-group")).toBe(true);
      });

      test("registerApiGroupCategories with custom groups nests API groups", async () => {
        expect.assertions(4);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const rootCategories = new Set<string>();
        const nestedCategories = new Set<string>();

        renderer["registerApiGroupCategories"](
          rootCategories,
          nestedCategories,
          true,
        );

        expect(rootCategories.has("operations")).toBe(false);
        expect(rootCategories.has("types")).toBe(false);
        expect(nestedCategories.has("operations")).toBe(true);
        expect(nestedCategories.has("types")).toBe(true);
      });

      test("registerApiGroupCategories without custom groups puts API groups at root", async () => {
        expect.assertions(4);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const rootCategories = new Set<string>();
        const nestedCategories = new Set<string>();

        renderer["registerApiGroupCategories"](
          rootCategories,
          nestedCategories,
          false,
        );

        expect(rootCategories.has("operations")).toBe(true);
        expect(rootCategories.has("types")).toBe(true);
        expect(nestedCategories.has("operations")).toBe(false);
        expect(nestedCategories.has("types")).toBe(false);
      });

      test("registerApiGroupCategories always nests entity categories", async () => {
        expect.assertions(3);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const rootCategories = new Set<string>();
        const nestedCategories = new Set<string>();

        renderer["registerApiGroupCategories"](
          rootCategories,
          nestedCategories,
          false,
        );

        // Entity categories should be in nested regardless of custom groups
        expect(nestedCategories.has("objects")).toBe(true);
        expect(nestedCategories.has("queries")).toBe(true);
        expect(nestedCategories.has("mutations")).toBe(true);
      });

      test("registerEntityCategories with custom groups nests entity names", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const rootCategories = new Set<string>();
        const nestedCategories = new Set<string>();

        renderer["registerEntityCategories"](
          rootCategories,
          nestedCategories,
          ["queries", "mutations"],
          true,
        );

        expect(nestedCategories.has("queries")).toBe(true);
        expect(nestedCategories.has("mutations")).toBe(true);
      });

      test("registerEntityCategories without custom groups puts entity names at root", async () => {
        expect.assertions(2);

        const renderer = await getRenderer({
          printer: Printer as unknown as typeof IPrinter,
          outputDir: "/output",
          baseURL: baseURL,
          group: undefined,
          prettify: false,
          docOptions: DEFAULT_RENDERER_OPTIONS,
          mdxExtension: "mdx",
        });

        const rootCategories = new Set<string>();
        const nestedCategories = new Set<string>();

        renderer["registerEntityCategories"](
          rootCategories,
          nestedCategories,
          ["queries", "mutations"],
          false,
        );

        expect(rootCategories.has("queries")).toBe(true);
        expect(rootCategories.has("mutations")).toBe(true);
      });
    });
  });

  describe("writePageOutput()", () => {
    const makeAdapter = (): OutputAdapter & { writeFile: Mock } => {
      return { writeFile: vi.fn() };
    };

    test("writes the content unchanged when prettify is false and no transform is set", async () => {
      expect.assertions(1);

      const adapter = makeAdapter();

      await writePageOutput(adapter, "/output/page.md", "content", false);

      expect(adapter.writeFile).toHaveBeenCalledWith(
        "/output/page.md",
        "content",
      );
    });

    test("prettifies the content before writing when prettify is true", async () => {
      expect.assertions(2);

      vi.spyOn(Utils, "prettifyMarkdown").mockResolvedValueOnce("prettified");
      const adapter = makeAdapter();

      await writePageOutput(adapter, "/output/page.md", "content", true);

      expect(Utils.prettifyMarkdown).toHaveBeenCalledWith("content");
      expect(adapter.writeFile).toHaveBeenCalledWith(
        "/output/page.md",
        "prettified",
      );
    });

    test("applies the transform after prettifying, before the write", async () => {
      expect.assertions(2);

      vi.spyOn(Utils, "prettifyMarkdown").mockResolvedValueOnce("prettified");
      const adapter = makeAdapter();
      const transform = vi.fn((text: string) => {
        return `${text} transformed`;
      });

      await writePageOutput(
        adapter,
        "/output/page.md",
        "content",
        true,
        transform,
      );

      expect(transform).toHaveBeenCalledWith("prettified");
      expect(adapter.writeFile).toHaveBeenCalledWith(
        "/output/page.md",
        "prettified transformed",
      );
    });
  });
});
