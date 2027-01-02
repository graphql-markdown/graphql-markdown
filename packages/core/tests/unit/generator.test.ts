import type { Mock, MockInstance } from "vitest";

vi.useFakeTimers();

import type {
  DiffMethodConfig,
  DiffModule,
  DirectiveName,
  GeneratorOptions,
  GraphQLSchema,
  IPrinter,
  LoaderOption,
  LoadSchemaOptions,
  Maybe,
  PackageName,
  SchemaMap,
} from "@graphql-markdown/types";

import { GraphQLDirective } from "graphql/type";

import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// `readdir` backs the "output already exists" check and `access` the "changelog
// page already exists" one (present by default); the rest stays real.
vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  return {
    ...original,
    access: vi.fn().mockResolvedValue(undefined),
    readdir: vi.fn().mockResolvedValue([]),
  };
});

import * as GraphQL from "@graphql-markdown/graphql";
vi.mock("@graphql-markdown/graphql", () => {
  return {
    always: vi.fn(() => {
      return (): boolean => {
        return true;
      };
    }),
    getDocumentLoaders: vi.fn(),
    getGroups: vi.fn(),
    getSchemaMap: vi.fn(),
    loadSchema: vi.fn(),
  };
});

import { DiffMethod, TypeHierarchy } from "../../src/config";
import * as CoreDiff from "../../src/diff";
import type { SchemaChangeCheck } from "../../src/diff";

vi.mock("../../src/diff");
import * as CoreRenderer from "../../src/render/renderer";
import type { DiffCheckEvent } from "../../src/events";
import {
  ConfigBuildEvents,
  DiffEvents,
  RenderFilesEvents,
  SchemaEvents,
} from "../../src/events";

vi.mock("../../src/render/renderer");
import { Printer } from "@graphql-markdown/printer-legacy";
import * as CorePrinter from "../../src/render/printer";

vi.mock("../../src/render/printer");
import * as CoreTelemetry from "../../src/telemetry";

vi.mock("../../src/telemetry");

import { getEvents, resetEvents } from "../../src/events/emitter";

/*
 * `generateDocFromSchema()` calls the helpers exported by `src/generator.ts`
 * (`loadMDXModule`, `loadGraphqlSchema`, `getSchemaDifferences`,
 * `resolveSkipAndOnlyDirectives`) through their local bindings. Under the ESM
 * transform a namespace spy (`vi.spyOn(GeneratorModule, ...)`) is therefore
 * never in the call path, so the tests below drive and observe those helpers
 * through their own cross-module dependencies instead.
 */

/**
 * Virtual module resolved by `loadMDXModule("custom-mdx-parser")`. Every export
 * the generator probes must exist as a key, because Vitest throws when a mocked
 * module is asked for an export its factory did not declare. Values are reset
 * before each test.
 */
const { mdxParserStub } = vi.hoisted(() => {
  return {
    mdxParserStub: {
      createMDXFormatter: undefined,
      default: undefined,
      formatMDXFrontmatter: undefined,
      mdxDeclaration: undefined,
      mdxExtension: undefined,
      transformRenderedPage: undefined,
    } as Record<string, unknown>,
  };
});
vi.mock("custom-mdx-parser", () => {
  return mdxParserStub;
});

/**
 * Virtual mock of the optional `@graphql-markdown/changelog` package. Every
 * export core consumes must be declared: Vitest throws when a mocked module
 * is asked for an export its factory did not declare.
 */
const { changelogStub } = vi.hoisted(() => {
  return {
    changelogStub: {
      MAX_CHANGELOG_ENTRIES: 100,
      buildBadgeIndexFromWindow: vi.fn(),
      buildChangeBadgeIndex: vi.fn(),
      generateChangelog: vi.fn(),
      generateChangelogResult: vi.fn(),
      renderChangelogPage: vi.fn(),
      selectBadgeWindow: vi.fn(),
    },
  };
});
// `generateChangelogResult` wraps `generateChangelog` so the tests stub one call.
changelogStub.generateChangelogResult.mockImplementation(
  async (...args: unknown[]) => {
    return {
      entries: await changelogStub.generateChangelog(...args),
      source: "git",
    };
  },
);
vi.mock("@graphql-markdown/changelog", () => {
  return changelogStub;
});

/**
 * Virtual mock of `@graphql-markdown/diff` exporting ONLY `compareSchemas`:
 * valid for the changelog (which never calls `checkSchemaChanges`) but not a
 * full diff module for the generation skip decision.
 */
vi.mock("@graphql-markdown/diff", () => {
  return { compareSchemas: vi.fn() };
});

/**
 * Real, unmocked package used as a diff module WITHOUT a `compareSchemas`
 * export: invalid for the changelog.
 */
const MODULE_WITHOUT_COMPARE_SCHEMAS = "@graphql-markdown/helpers" as const;

/**
 * Drives the internal `loadGraphqlSchema()` call through the
 * `@graphql-markdown/graphql` functions it depends on.
 */
const mockSchemaLoad = (schema: Maybe<GraphQLSchema>): void => {
  vi.mocked(GraphQL.getDocumentLoaders).mockResolvedValueOnce(
    {} as unknown as LoaderOption,
  );
  vi.mocked(GraphQL.loadSchema).mockResolvedValueOnce(schema!);
};

// Import helper functions for direct testing
import * as GeneratorModule from "../../src/generator";
const {
  loadMDXModule,
  loadGraphqlSchema,
  getSchemaDifferences,
  resolveSkipAndOnlyDirectives,
  getFormatterFromMDXModule,
  getMDXModuleProperty,
} = GeneratorModule;

const PAGE = { category: "Objects", filePath: "objects/x.md", name: "X" };

const mockRenderer = {
  generateCategoryMetafile: vi.fn(),
  generateCategoryMetafileType: vi.fn(),
  renderRootTypes: vi.fn(),
  renderTypeEntities: vi.fn(),
  renderHomepage: vi.fn(),
  preCollectCategories: vi.fn(),
  preCollectGeneratedDocPaths: vi.fn(),
} as unknown as CoreRenderer.Renderer;

import { generateDocFromSchema } from "../../src";

/**
 * A diff module stub as returned by the mocked `checkSchemaChanges()`: the generator
 * detects optional capabilities (e.g. `updateSchemaReference`) on this object,
 * not on the `@graphql-markdown/diff` package itself.
 */
const diffModuleStub = (overrides: Partial<DiffModule> = {}): DiffModule => {
  return {
    checkSchemaChanges: vi.fn(),
    ...overrides,
  };
};

/** The object-form diffMethod used by the tests that exercise a diff module. */
const diffMethodConfig: DiffMethodConfig = {
  module: "@graphql-markdown/diff",
  method: "SCHEMA-DIFF",
};

/** Queues a `checkSchemaChanges()` result for the automocked `../../src/diff` module. */
const mockSchemaCheck = (
  check: Partial<SchemaChangeCheck> & { changed: boolean },
): void => {
  vi.mocked(CoreDiff.checkSchemaChanges).mockResolvedValueOnce({
    changes: undefined,
    module: diffModuleStub(),
    ...check,
  } as SchemaChangeCheck);
};

describe("generator", () => {
  describe("generateDocFromSchema()", () => {
    const options: GeneratorOptions = {
      baseURL: "base URL",
      diffMethod: "NONE" as DiffMethod,
      docOptions: {
        index: true,
        frontMatter: {},
        sectionHeaderId: false,
      },
      homepageLocation: "homepage location",
      linkRoot: "link root",
      metatags: [],
      onlyDocDirective: [],
      prettify: true,
      printTypeOptions: {
        codeSection: true,
        deprecated: "skip",
        exampleSection: false,
        parentTypePrefix: true,
        relatedTypeSection: true,
        typeBadges: true,
        hierarchy: TypeHierarchy.API,
      },
      outputDir: "output dir",
      schemaLocation: "schema location",
      tmpDir: "temp dir",
      skipDocDirective: ["docDirective" as DirectiveName],
    };

    beforeAll(() => {
      Object.assign(globalThis, { logger: globalThis.console });
    });

    beforeEach(() => {
      for (const key of Object.keys(mdxParserStub)) {
        mdxParserStub[key] = undefined;
      }

      // silent console
      vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
      vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
      vi.spyOn(globalThis.console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.clearAllMocks();
      // clearAllMocks keeps implementations: drop unused once-values and the
      // readdir result so tests stay independent under --sequence.shuffle.
      // A skipped run never maps, prints or renders, so its queued values must
      // not leak into the next test either.
      for (const fn of [
        CoreDiff.checkSchemaChanges,
        GraphQL.getDocumentLoaders,
        GraphQL.loadSchema,
        GraphQL.getSchemaMap,
        CorePrinter.getPrinter,
        CoreRenderer.getRenderer,
      ]) {
        vi.mocked(fn).mockReset();
      }
      vi.mocked(readdir)
        .mockReset()
        .mockResolvedValue([] as never);
      resetEvents();
    });

    afterAll(() => {
      delete (globalThis as { logger?: unknown }).logger;
    });

    const getDirective = (name: string): GraphQLDirective => {
      return new GraphQLDirective({ name, locations: [] });
    };

    test.each([[undefined], ["custom-mdx-parser"]])(
      "passes options to Printer and Renderer with formatter set to %s",
      async (formatter) => {
        expect.assertions(2);

        const mockSchema = { getDirective } as unknown as GraphQLSchema;
        const mockDirective = new GraphQLDirective({
          name: "docDirective",
          locations: [],
        });

        // The `custom-mdx-parser` virtual module exports nothing usable, so
        // no formatter is derived from it. `getSchemaDifferences()`
        // returns true because `diffMethod` is NONE, and
        // `resolveSkipAndOnlyDirectives()` runs for real against `mockSchema`,
        // resolving `skipDocDirective` to `mockDirective`.
        mockSchemaLoad(mockSchema);

        // Mock GraphQL package functions still needed
        vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
          objects: {},
        } as SchemaMap);
        vi.spyOn(GraphQL, "getGroups").mockReturnValueOnce(undefined);

        const getPrinterSpy = vi
          .spyOn(CorePrinter, "getPrinter")
          .mockResolvedValueOnce({} as unknown as typeof IPrinter);
        const rendererSpy = vi
          .spyOn(CoreRenderer, "getRenderer")
          .mockResolvedValueOnce(mockRenderer);

        await generateDocFromSchema({ ...options, formatter });

        expect(getPrinterSpy).toHaveBeenCalledWith(
          {
            baseURL: options.baseURL,
            linkRoot: options.linkRoot,
            schema: mockSchema,
          },
          {
            decorators: undefined,
            groups: undefined,
            meta: {
              generatorFrameworkName: undefined,
              generatorFrameworkVersion: undefined,
            },
            metatags: [],
            printTypeOptions: options.printTypeOptions,
            onlyDocDirectives: [],
            sectionHeaderId: false,
            skipDocDirectives: [mockDirective],
          },
          undefined,
          undefined,
          expect.anything(), // event emitter
        );
        expect(rendererSpy).toHaveBeenCalledWith({
          printer: {},
          outputDir: options.outputDir,
          baseURL: options.baseURL,
          linkRoot: options.linkRoot,
          group: undefined,
          prettify: options.prettify,
          docOptions: {
            ...options.docOptions,
            deprecated: options.printTypeOptions!.deprecated,
            hierarchy: options.printTypeOptions!.hierarchy,
          },
          mdxExtension: formatter === undefined ? ".md" : ".mdx",
          // outputAdapter: unset, so the renderer falls back to the filesystem
          outputAdapter: undefined,
        });
      },
    );

    test("forwards the top-level decorators option to the printer", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(GraphQL, "getGroups").mockReturnValueOnce(undefined);
      const getPrinterSpy = vi
        .spyOn(CorePrinter, "getPrinter")
        .mockResolvedValueOnce({} as unknown as typeof IPrinter);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      const decorators = {
        responses: {
          predicate: () => {
            return true;
          },
          render: () => {
            return "x";
          },
        },
      };

      await generateDocFromSchema({
        ...options,
        decorators,
      } as GeneratorOptions);

      expect(getPrinterSpy.mock.calls[0][1]?.decorators).toStrictEqual(
        decorators,
      );
    });

    test("prints summary when completed", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(GraphQL, "getGroups").mockReturnValueOnce(undefined);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      mockRenderer.renderRootTypes.mockResolvedValueOnce([PAGE]);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      const loggerSpy = vi.spyOn(globalThis.console, "info");

      await generateDocFromSchema(options);

      expect(loggerSpy.mock.calls).toMatchInlineSnapshot(`
[
  [
    "Documentation successfully generated in "output dir" with base URL "base URL".",
  ],
  [
    "1 pages generated in 0.000s from schema "schema location".",
  ],
]
`);
    });

    test("emits config:afterBuild with the resolved config before loading the schema", async () => {
      expect.assertions(2);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;
      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      const calls: string[] = [];
      let receivedConfig: Maybe<GeneratorOptions>;
      getEvents().on(ConfigBuildEvents.AFTER_BUILD, (event) => {
        calls.push(ConfigBuildEvents.AFTER_BUILD);
        receivedConfig = event.data.config as GeneratorOptions;
      });
      getEvents().on(SchemaEvents.BEFORE_LOAD, () => {
        calls.push(SchemaEvents.BEFORE_LOAD);
      });

      await generateDocFromSchema(options);

      expect(calls).toStrictEqual([
        ConfigBuildEvents.AFTER_BUILD,
        SchemaEvents.BEFORE_LOAD,
      ]);
      expect(receivedConfig).toMatchObject({ baseURL: options.baseURL });
    });

    test("uses preloadedSchema without loading, still emitting the load events", async () => {
      expect.assertions(4);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      const calls: string[] = [];
      let loadedSchema: unknown;
      getEvents().on(SchemaEvents.BEFORE_LOAD, () => {
        calls.push(SchemaEvents.BEFORE_LOAD);
      });
      getEvents().on(SchemaEvents.AFTER_LOAD, (event) => {
        calls.push(SchemaEvents.AFTER_LOAD);
        loadedSchema = event.data.schema;
      });

      await generateDocFromSchema({ ...options, preloadedSchema: mockSchema });

      expect(GraphQL.loadSchema).not.toHaveBeenCalled();
      expect(calls).toStrictEqual([
        SchemaEvents.BEFORE_LOAD,
        SchemaEvents.AFTER_LOAD,
      ]);
      expect(loadedSchema).toBe(mockSchema);
      expect(mockRenderer.renderRootTypes).toHaveBeenCalledWith("objects", {});
    });

    test("applies config mutated by an afterConfigBuildHook listener", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;
      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      const rendererSpy = vi
        .spyOn(CoreRenderer, "getRenderer")
        .mockResolvedValueOnce(mockRenderer);

      getEvents().on(ConfigBuildEvents.AFTER_BUILD, (event) => {
        (event.data.config as GeneratorOptions).baseURL = "mutated base URL";
      });

      // Copy `options` before passing it in: the hook mutates `event.data.config`
      // in place (same reference as whatever's passed to `generateDocFromSchema`),
      // and `options` is shared across every test in this describe block.
      await generateDocFromSchema({ ...options });

      expect(rendererSpy).toHaveBeenCalledWith(
        expect.objectContaining({ baseURL: "mutated base URL" }),
      );
    });

    test("pre-collects generated doc paths from the root types before rendering", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;
      mockSchemaLoad(mockSchema);

      const rootTypes = { objects: {} } as SchemaMap;
      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce(rootTypes);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema({ ...options });

      expect(mockRenderer.preCollectGeneratedDocPaths).toHaveBeenCalledWith(
        rootTypes,
      );
    });

    test("returns early when loadGraphqlSchema returns undefined", async () => {
      expect.assertions(2);

      // `loadGraphqlSchema()` returns undefined when it cannot build loaders,
      // which is the only observable way to reach the early return now that the
      // internal call cannot be intercepted.
      const getDocumentLoadersSpy = vi
        .mocked(GraphQL.getDocumentLoaders)
        .mockResolvedValueOnce(undefined);
      const loggerSpy = vi.spyOn(console, "error");

      await generateDocFromSchema({} as unknown as GeneratorOptions);

      expect(getDocumentLoadersSpy).toHaveBeenCalled();
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining("Failed to load GraphQL schema"),
      );
    });

    test("does not log URL credentials when the schema is missing", async () => {
      vi.mocked(GraphQL.getDocumentLoaders).mockResolvedValueOnce(undefined);
      const loggerSpy = vi.spyOn(console, "error");

      await generateDocFromSchema({
        schemaLocation: "https://x.test/graphql?SECRET",
      } as unknown as GeneratorOptions);

      expect(loggerSpy).toHaveBeenCalledWith(
        'Failed to load GraphQL schema from location "https://x.test/graphql?***".',
      );
    });

    test("reports a missing schema to telemetry", async () => {
      vi.mocked(GraphQL.getDocumentLoaders).mockResolvedValueOnce(undefined);
      const telemetry = { trigger: "cli" as const };

      await generateDocFromSchema({
        telemetryContext: telemetry,
      } as unknown as GeneratorOptions);

      expect(CoreTelemetry.reportGeneration).toHaveBeenCalledWith(
        expect.objectContaining({ telemetry, noSchema: true, pages: 0 }),
      );
    });

    test("reports a thrown error to telemetry and rethrows it", async () => {
      const failure = new Error("boom");
      vi.mocked(GraphQL.getDocumentLoaders).mockRejectedValueOnce(failure);

      await expect(
        generateDocFromSchema({} as unknown as GeneratorOptions),
      ).rejects.toThrow("boom");

      expect(CoreTelemetry.reportGeneration).toHaveBeenCalledWith(
        expect.objectContaining({ error: failure }),
      );
    });

    test("calls getSchemaDifferences and respects result", async () => {
      expect.assertions(2);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);
      // `getSchemaDifferences()` is observed through `checkSchemaChanges()`, the
      // cross-module dependency it delegates the comparison to. A diff module
      // config is required for the delegation to happen at all: `NONE`/`FORCE`
      // short-circuit before any module is involved.
      const checkSpy = vi
        .mocked(CoreDiff.checkSchemaChanges)
        .mockResolvedValueOnce({
          changed: true,
          module: diffModuleStub(),
        } as SchemaChangeCheck);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);
      const loggerSpy = vi.spyOn(console, "info");

      await generateDocFromSchema({
        ...options,
        diffMethod: diffMethodConfig,
      });

      expect(checkSpy).toHaveBeenCalledWith(
        mockSchema,
        "temp dir",
        diffMethodConfig,
        { isDefaultTmpDir: false, schemaLocation: "schema location" },
      );
      expect(loggerSpy).not.toHaveBeenCalledWith(
        `No changes detected in schema "schema location".`,
      );
    });

    test("getSchemaDifferences not called when diffMethod is NONE", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);
      const checkSpy = vi.mocked(CoreDiff.checkSchemaChanges);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema({
        ...options,
        diffMethod: DiffMethod.NONE,
      });

      // `getSchemaDifferences()` short-circuits on DiffMethod.NONE, which is
      // observable as its `checkSchemaChanges()` dependency never being called.
      expect(checkSpy).not.toHaveBeenCalled();
    });

    test("reports the pages count to telemetry on success", async () => {
      const mockSchema = { getDirective } as unknown as GraphQLSchema;
      mockSchemaLoad(mockSchema);
      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      mockRenderer.renderRootTypes.mockResolvedValueOnce([PAGE]);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);
      const telemetry = { trigger: "cli" as const };

      await generateDocFromSchema({ ...options, telemetryContext: telemetry });

      expect(CoreTelemetry.reportGeneration).toHaveBeenCalledWith(
        expect.objectContaining({
          telemetry,
          pages: 1,
          noSchema: false,
          error: undefined,
        }),
      );
    });

    test("does not count pages that were skipped or empty", async () => {
      const mockSchema = { getDirective } as unknown as GraphQLSchema;
      mockSchemaLoad(mockSchema);
      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      mockRenderer.renderRootTypes.mockResolvedValueOnce([PAGE, undefined]);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);
      const telemetry = { trigger: "cli" as const };

      await generateDocFromSchema({ ...options, telemetryContext: telemetry });

      expect(CoreTelemetry.reportGeneration).toHaveBeenCalledWith(
        expect.objectContaining({ pages: 1 }),
      );
    });

    test("correctly calculates execution time", async () => {
      expect.assertions(2);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      // Mock process.hrtime.bigint to return predictable values
      const originalHrtime = process.hrtime.bigint;
      const mockHrtime = vi
        .fn()
        .mockReturnValueOnce(1000000000n) // start time
        .mockReturnValueOnce(2000000000n) // end time
        .mockReturnValue(2000000000n); // telemetry duration

      process.hrtime.bigint = mockHrtime;

      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      mockRenderer.renderRootTypes.mockResolvedValueOnce([PAGE]);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      const loggerSpy = vi.spyOn(globalThis.console, "info");

      await generateDocFromSchema(options);

      expect(mockHrtime).toHaveBeenCalledTimes(3);
      expect(loggerSpy).toHaveBeenCalledWith(
        '1 pages generated in 1.000s from schema "schema location".',
      );

      // Restore original function
      process.hrtime.bigint = originalHrtime;
    });

    test("separates several schema locations with a comma and a space", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;
      mockSchemaLoad(mockSchema);
      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      mockRenderer.renderRootTypes.mockResolvedValueOnce([PAGE]);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      const loggerSpy = vi.spyOn(globalThis.console, "info");

      await generateDocFromSchema({
        ...options,
        schemaLocation: ["./a.graphql", "./b.graphql"],
      });

      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('schema "./a.graphql, ./b.graphql".'),
      );
    });

    test("passes configuration to printer and renderer", async () => {
      expect.assertions(3);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      const getPrinterSpy = vi
        .spyOn(CorePrinter, "getPrinter")
        .mockResolvedValueOnce({} as unknown as typeof IPrinter);

      await generateDocFromSchema(options);

      // Verify object literals are passed correctly with all expected properties
      expect(getPrinterSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          baseURL: options.baseURL,
          linkRoot: options.linkRoot,
          schema: expect.anything(),
        }),
        expect.objectContaining({
          decorators: undefined,
          groups: undefined,
          meta: expect.any(Object),
          metatags: expect.any(Array),
          printTypeOptions: expect.any(Object),
          onlyDocDirectives: expect.any(Array),
          skipDocDirectives: expect.any(Array),
        }),
        undefined,
        undefined,
        expect.anything(), // event emitter
      );

      // Verify that the meta object contains expected properties
      expect(getPrinterSpy.mock.calls[0][1]?.meta).toEqual({
        generatorFrameworkName: undefined,
        generatorFrameworkVersion: undefined,
      });

      // Verify printTypeOptions are passed intact
      expect(getPrinterSpy.mock.calls[0][1]?.printTypeOptions).toEqual(
        options.printTypeOptions,
      );
    });

    test("propagates docOptions.sectionHeaderId to printer options", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(GraphQL, "getGroups").mockReturnValueOnce(undefined);

      const getPrinterSpy = vi
        .spyOn(CorePrinter, "getPrinter")
        .mockResolvedValueOnce({} as unknown as typeof IPrinter);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema({
        ...options,
        docOptions: {
          ...options.docOptions,
          sectionHeaderId: false,
        },
      });

      expect(getPrinterSpy).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          sectionHeaderId: false,
        }),
        undefined,
        undefined,
        expect.anything(),
      );
    });

    test("processes all root types from schema map", async () => {
      expect.assertions(7);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);

      // Create a comprehensive schema map with all possible root types
      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: { TestObject: {} },
        inputs: { TestInput: {} },
        interfaces: { TestInterface: {} },
        scalars: { TestScalar: {} },
        enums: { TestEnum: {} },
        unions: { TestUnion: {} },
      } as unknown as SchemaMap);

      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );

      const rendererMock = {
        ...mockRenderer,
        renderRootTypes: vi.fn().mockResolvedValue({}),
      } as unknown as CoreRenderer.Renderer;

      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(rendererMock);

      await generateDocFromSchema(options);

      // Verify all schema types are processed
      expect(rendererMock.renderRootTypes).toHaveBeenCalledWith("objects", {
        TestObject: {},
      });
      expect(rendererMock.renderRootTypes).toHaveBeenCalledWith("inputs", {
        TestInput: {},
      });
      expect(rendererMock.renderRootTypes).toHaveBeenCalledWith("interfaces", {
        TestInterface: {},
      });
      expect(rendererMock.renderRootTypes).toHaveBeenCalledWith("scalars", {
        TestScalar: {},
      });
      expect(rendererMock.renderRootTypes).toHaveBeenCalledWith("enums", {
        TestEnum: {},
      });
      expect(rendererMock.renderRootTypes).toHaveBeenCalledWith("unions", {
        TestUnion: {},
      });

      expect(rendererMock.renderRootTypes).toHaveBeenCalledTimes(6);
    });

    test("handles empty schema map gracefully", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);

      // Test with completely empty schema map
      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({} as SchemaMap);

      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      const loggerSpy = vi.spyOn(globalThis.console, "info");

      await generateDocFromSchema(options);

      // Verify execution completes and summary is printed even with empty schema
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining("Documentation successfully generated"),
      );
    });

    test("does not report success when a render hook failed", async () => {
      expect.assertions(2);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;
      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({} as SchemaMap);
      vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
        {} as unknown as typeof IPrinter,
      );
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      // a formatter hook that cannot finish, eg. mdBook failing to write its
      // required SUMMARY.md
      getEvents().on(RenderFilesEvents.AFTER_RENDER, () => {
        throw new Error("SUMMARY.md write failed");
      });

      const infoSpy = vi.spyOn(globalThis.console, "info");
      const errorSpy = vi.spyOn(globalThis.console, "error");

      await generateDocFromSchema(options);

      expect(infoSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("Documentation successfully generated"),
      );
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("the output is incomplete"),
      );
    });

    describe("diff gates generation", () => {
      const file = {
        isFile: () => {
          return true;
        },
      };
      const dir = {
        isFile: () => {
          return false;
        },
      };
      const setup = () => {
        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({} as SchemaMap);
        vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
          {} as unknown as typeof IPrinter,
        );
        vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(
          mockRenderer,
        );
      };
      const generate = async (
        diffMethod: GeneratorOptions["diffMethod"],
        extra: Partial<GeneratorOptions> = {},
      ) => {
        return generateDocFromSchema({
          ...options,
          diffMethod,
          ...extra,
        });
      };

      beforeEach(() => {
        vi.mocked(readdir).mockResolvedValue([] as never);
      });

      test.each([
        ["generated", true],
        ["skipped", false],
      ])("does not log URL credentials on a %s run", async (_, changed) => {
        setup();
        mockSchemaCheck({ changed });
        vi.mocked(readdir).mockResolvedValue([file] as never);
        const spies = [
          vi.spyOn(console, "info"),
          vi.spyOn(console, "warn"),
          vi.spyOn(console, "error"),
        ];

        await generate(diffMethodConfig, {
          schemaLocation: "https://x.test/graphql?SECRET",
        });

        const logs = JSON.stringify(
          spies.flatMap((spy) => {
            return spy.mock.calls;
          }),
        );
        expect(logs).toContain("https://x.test/graphql?***");
        expect(logs).not.toContain("SECRET");
      });

      test("skips an unchanged schema with existing output", async () => {
        expect.assertions(6);

        setup();
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([file] as never);
        const infoSpy = vi.spyOn(console, "info");

        const outcome = await generate(diffMethodConfig);

        expect(outcome).toStrictEqual({
          pages: 0,
          noSchema: false,
          skipped: true,
        });
        expect(infoSpy).toHaveBeenCalledWith(
          'No changes detected in schema "schema location": documentation not regenerated. Use --force to regenerate.',
        );
        expect(
          infoSpy.mock.calls.filter(([message]) => {
            return String(message).startsWith("No changes detected");
          }),
        ).toHaveLength(1);
        expect(mockRenderer.renderRootTypes).not.toHaveBeenCalled();
        expect(mockRenderer.renderHomepage).not.toHaveBeenCalled();
        expect(CoreDiff.refreshSchemaReference).not.toHaveBeenCalled();
      });

      test("reports a skipped run to telemetry without throwing", async () => {
        expect.assertions(1);

        setup();
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([file] as never);

        await generate(diffMethodConfig);

        expect(CoreTelemetry.reportGeneration).toHaveBeenCalledWith(
          expect.objectContaining({ pages: 0, error: undefined }),
        );
      });

      test("regenerates and saves the reference when the schema changed", async () => {
        expect.assertions(3);

        setup();
        // The reference refresh is gated on the loaded module exporting
        // `updateSchemaReference`, so the stub must provide it.
        mockSchemaCheck({
          changed: true,
          module: diffModuleStub({ updateSchemaReference: vi.fn() }),
        });
        vi.mocked(readdir).mockResolvedValue([file] as never);

        const outcome = await generate(diffMethodConfig);

        expect(outcome.skipped).toBe(false);
        expect(mockRenderer.renderHomepage).toHaveBeenCalledTimes(1);
        expect(CoreDiff.refreshSchemaReference).toHaveBeenCalledTimes(1);
      });

      test.each([
        ["an empty output folder", [] as unknown[]],
        ["an output folder with only folders", [dir]],
      ])("does not skip with %s", async (_label, entries) => {
        expect.assertions(2);

        setup();
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue(entries as never);

        const outcome = await generate(diffMethodConfig);

        expect(outcome.skipped).toBe(false);
        expect(mockRenderer.renderHomepage).toHaveBeenCalledTimes(1);
      });

      test("does not skip when the output folder is missing", async () => {
        expect.assertions(1);

        setup();
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockRejectedValue(new Error("ENOENT"));

        const outcome = await generate(diffMethodConfig);

        expect(outcome.skipped).toBe(false);
      });

      test("does not skip with a custom outputAdapter", async () => {
        expect.assertions(2);

        setup();
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([file] as never);

        const outcome = await generate(diffMethodConfig, {
          outputAdapter: {
            writeFile: vi.fn(),
            readFile: vi.fn(),
          },
        });

        expect(outcome.skipped).toBe(false);
        expect(readdir).not.toHaveBeenCalled();
      });

      test.each(["NONE", "FORCE"])("never skips with %s", async (method) => {
        expect.assertions(2);

        setup();
        const checkSpy = vi.mocked(CoreDiff.checkSchemaChanges);
        vi.mocked(readdir).mockResolvedValue([file] as never);

        const outcome = await generate(method as DiffMethod);

        expect(outcome.skipped).toBe(false);
        // `NONE`/`FORCE` are core settings: no diff module is involved.
        expect(checkSpy).not.toHaveBeenCalled();
      });
    });

    describe("diff hook decision", () => {
      const setup = () => {
        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({} as SchemaMap);
        vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
          {} as unknown as typeof IPrinter,
        );
        vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(
          mockRenderer,
        );
      };
      const hookWith = (output: boolean) => {
        getEvents().on(DiffEvents.AFTER_CHECK, (event: DiffCheckEvent) => {
          event.output = output;
        });
      };
      const run = async (diffMethod: GeneratorOptions["diffMethod"]) => {
        return generateDocFromSchema({ ...options, diffMethod });
      };

      test("honors a veto with a module-backed diff and changes", async () => {
        expect.assertions(3);

        setup();
        mockSchemaCheck({
          changed: true,
          module: diffModuleStub({ updateSchemaReference: vi.fn() }),
        });
        hookWith(false);

        await run(diffMethodConfig);

        expect(mockRenderer.renderHomepage).not.toHaveBeenCalled();
        expect(mockRenderer.renderRootTypes).not.toHaveBeenCalled();
        expect(CoreDiff.refreshSchemaReference).not.toHaveBeenCalled();
      });

      test.each(["NONE", "FORCE"])("ignores a veto with %s", async (method) => {
        expect.assertions(2);

        setup();
        const infoSpy = vi.spyOn(console, "info");
        hookWith(false);

        await run(method as DiffMethod);

        expect(mockRenderer.renderHomepage).toHaveBeenCalledTimes(1);
        expect(
          infoSpy.mock.calls.filter(([message]) => {
            return String(message).includes("diff hook decision");
          }),
        ).toHaveLength(1);
      });

      test("regenerates an unchanged schema when a hook sets output = true", async () => {
        expect.assertions(1);

        setup();
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([
          {
            isFile: () => {
              return true;
            },
          },
        ] as never);
        hookWith(true);

        await run(diffMethodConfig);

        expect(mockRenderer.renderHomepage).toHaveBeenCalledTimes(1);
      });
    });

    describe("changelog page", () => {
      const file = {
        isFile: () => {
          return true;
        },
      };

      beforeEach(() => {
        changelogStub.generateChangelog.mockResolvedValue([]);
        changelogStub.renderChangelogPage.mockReturnValue("rendered changelog");
        vi.mocked(readdir).mockResolvedValue([] as never);
      });

      /** Sets up a run that reaches the render phase (schema changed). */
      const setupGeneration = () => {
        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({} as SchemaMap);
        vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
          {} as unknown as typeof IPrinter,
        );
        vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(
          mockRenderer,
        );
      };

      test("writes the changelog page through the shared write pipeline", async () => {
        expect.assertions(3);

        setupGeneration();

        await generateDocFromSchema({
          ...options,
          changelog: { source: "snapshot" },
        });

        expect(changelogStub.generateChangelog).toHaveBeenCalledTimes(1);
        // Same pipeline as type pages: resolved adapter, page path, content,
        // prettify flag, transform (none without a formatter module).
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledWith(
          expect.anything(),
          join("output dir", "SCHEMA_CHANGELOG.md"),
          "rendered changelog",
          true,
          undefined,
        );
        expect(mockRenderer.renderHomepage).toHaveBeenCalledTimes(1);
      });

      test("still writes the changelog page when the link resolver cannot be created on a full generation", async () => {
        expect.assertions(3);

        mockSchemaLoad({
          getDirective,
          getQueryType: () => {
            throw new Error("bad schema");
          },
        } as unknown as GraphQLSchema);
        vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({} as SchemaMap);
        vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
          {} as unknown as typeof IPrinter,
        );
        vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(
          mockRenderer,
        );
        vi.spyOn(Printer, "options", "get").mockReturnValue({} as never);
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        await generateDocFromSchema({
          ...options,
          changelog: { source: "snapshot" },
        });

        expect(
          changelogStub.renderChangelogPage.mock.calls[0][1].resolveLink,
        ).toBeUndefined();
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("The changelog entities are not linked"),
        );
        warnSpy.mockRestore();
      });

      describe("change badges", () => {
        const fooType = { name: "Foo" };
        const structuredEntries = [
          {
            ref: "v2",
            date: "2026-01-02",
            changes: [
              {
                type: "TYPE_ADDED",
                message: "Foo added",
                changePath: { kind: "type", type: "Foo" },
                category: "added",
              },
            ],
          },
        ];

        const runWithBadges = async (
          changelog: Record<string, unknown>,
        ): Promise<Mock> => {
          mockSchemaLoad({
            getDirective,
            getType: (name: string) => {
              return name === "Foo" ? fooType : undefined;
            },
          } as unknown as GraphQLSchema);
          vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce(
            {} as SchemaMap,
          );
          const getPrinterSpy = vi
            .spyOn(CorePrinter, "getPrinter")
            .mockResolvedValueOnce({} as unknown as typeof IPrinter);
          vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(
            mockRenderer,
          );
          await generateDocFromSchema({
            ...options,
            changelog: changelog as never,
          });
          return getPrinterSpy as unknown as Mock;
        };

        beforeEach(() => {
          changelogStub.buildChangeBadgeIndex.mockReset();
          changelogStub.buildChangeBadgeIndex.mockReturnValue({
            types: new Map([["Foo", "new"]]),
            members: new Map(),
          });
        });

        let warnSpy: MockInstance | undefined;

        /** Warnings logged, minus the entity-link one of the stubbed schema. */
        const badgeIrrelevantWarnings = (spy: MockInstance): string[] => {
          return spy.mock.calls
            .map(([message]) => {
              return String(message);
            })
            .filter((message) => {
              return !message.startsWith(
                "The changelog entities are not linked",
              );
            });
        };

        afterEach(() => {
          warnSpy?.mockRestore();
          warnSpy = undefined;
        });

        test("does not set the printer badges when the option is off", async () => {
          expect.assertions(2);

          changelogStub.generateChangelog.mockResolvedValue(structuredEntries);

          const getPrinterSpy = await runWithBadges({ source: "snapshot" });

          expect(getPrinterSpy.mock.calls[0][1].changeBadges).toBeUndefined();
          expect(changelogStub.buildChangeBadgeIndex).not.toHaveBeenCalled();
        });

        test("passes the badges resolved on the schema objects to the printer", async () => {
          expect.assertions(1);

          changelogStub.generateChangelog.mockResolvedValue(structuredEntries);

          const getPrinterSpy = await runWithBadges({
            source: "snapshot",
            badges: true,
          });

          expect(getPrinterSpy.mock.calls[0][1].changeBadges.get(fooType)).toBe(
            "new",
          );
        });

        test("stays silent about the badges when the changelog entries could not be loaded", async () => {
          expect.assertions(3);

          changelogStub.generateChangelog.mockRejectedValue(new Error("boom"));
          warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

          const getPrinterSpy = await runWithBadges({
            source: "snapshot",
            badges: true,
          });

          expect(getPrinterSpy.mock.calls[0][1].changeBadges).toBeUndefined();
          // The only warning is the changelog failure itself, none is about badges.
          expect(badgeIrrelevantWarnings(warnSpy)).toStrictEqual([
            expect.stringContaining(
              "An error occurred while generating the changelog",
            ),
          ]);
          expect(changelogStub.buildChangeBadgeIndex).not.toHaveBeenCalled();
        });

        test("warns once and shows no badge when the badge index cannot be built", async () => {
          expect.assertions(2);

          changelogStub.generateChangelog.mockResolvedValue(structuredEntries);
          changelogStub.buildChangeBadgeIndex.mockImplementation(() => {
            throw new Error("index failure");
          });
          warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

          const getPrinterSpy = await runWithBadges({
            source: "snapshot",
            badges: true,
          });

          expect(getPrinterSpy.mock.calls[0][1].changeBadges).toBeUndefined();
          expect(badgeIrrelevantWarnings(warnSpy)).toStrictEqual([
            "The change badges are not shown: index failure.",
          ]);
        });

        test("warns when the diff module reports no change path or category", async () => {
          expect.assertions(2);

          changelogStub.generateChangelog.mockResolvedValue([
            {
              ref: "v2",
              date: "2026-01-02",
              changes: [{ type: "TYPE_ADDED", message: "Foo added" }],
            },
          ]);
          warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

          const getPrinterSpy = await runWithBadges({
            source: "snapshot",
            badges: true,
          });

          expect(getPrinterSpy.mock.calls[0][1].changeBadges).toBeUndefined();
          expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining("changePath and category"),
          );
        });
      });

      test.each([
        ["enabled", { source: "snapshot" as const }, "SCHEMA_CHANGELOG.md"],
        ["disabled", undefined, undefined],
      ])(
        "reports the written changelog page to the render files hook when %s",
        async (_label, changelog, expected) => {
          expect.assertions(1);

          setupGeneration();
          const pageSpy = vi.fn();
          getEvents().on(RenderFilesEvents.AFTER_RENDER, (event) => {
            pageSpy((event as { data: { changelogPage?: string } }).data);
          });

          await generateDocFromSchema({ ...options, changelog });

          expect(pageSpy).toHaveBeenCalledWith(
            expect.objectContaining({ changelogPage: expected }),
          );
        },
      );

      test("passes the project root and the trusted flag to the changelog package", async () => {
        expect.assertions(2);

        setupGeneration();

        await generateDocFromSchema({
          ...options,
          changelog: { source: "snapshot" },
          changelogTrusted: true,
        });

        expect(changelogStub.generateChangelog).toHaveBeenCalledWith(
          expect.objectContaining({ source: "snapshot" }),
          expect.anything(),
          expect.anything(),
          "temp dir",
          null,
          {
            cwd: process.cwd(),
            trusted: true,
            isDefaultTmpDir: undefined,
          },
        );
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledTimes(1);
      });

      test("passes the project instance id to the changelog package", async () => {
        expect.assertions(1);

        setupGeneration();

        await generateDocFromSchema({
          ...options,
          id: "docs-v2",
          changelog: { source: "snapshot" },
          changelogTrusted: true,
        });

        expect(changelogStub.generateChangelog).toHaveBeenCalledWith(
          expect.anything(),
          expect.anything(),
          expect.anything(),
          "temp dir",
          null,
          expect.objectContaining({ instanceId: "docs-v2" }),
        );
      });

      test("treats the changelog config as untrusted when the flag is unknown", async () => {
        expect.assertions(1);

        setupGeneration();

        // No `changelogTrusted`: programmatic options that bypass buildConfig
        // fail closed, so an untrusted `changelog.file` stays inside the
        // project directory.
        await generateDocFromSchema({
          ...options,
          changelog: { source: "snapshot" },
        });

        expect(changelogStub.generateChangelog).toHaveBeenCalledWith(
          expect.objectContaining({ source: "snapshot" }),
          expect.anything(),
          expect.anything(),
          "temp dir",
          null,
          expect.objectContaining({ trusted: false }),
        );
      });

      test("passes the prettify option through to the write pipeline", async () => {
        expect.assertions(1);

        setupGeneration();

        await generateDocFromSchema({
          ...options,
          prettify: false,
          changelog: { source: "snapshot" },
        });

        expect(CoreRenderer.writePageOutput).toHaveBeenCalledWith(
          expect.anything(),
          expect.any(String),
          expect.any(String),
          false,
          undefined,
        );
      });

      test("generates the changelog page even when the diff skips type page generation", async () => {
        expect.assertions(6);

        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([file] as never);

        const outcome = await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
          changelog: { source: "snapshot" },
        });

        expect(outcome.skipped).toBe(true);
        expect(outcome.pages).toBe(0);
        // The changelog has its own notion of change (git history): it is
        // generated regardless of the diff skip decision.
        expect(changelogStub.generateChangelog).toHaveBeenCalledTimes(1);
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledTimes(1);
        // Type page generation stays skipped.
        expect(mockRenderer.renderRootTypes).not.toHaveBeenCalled();
        expect(mockRenderer.renderHomepage).not.toHaveBeenCalled();
      });

      test("initializes the printer on the skip path so the changelog can link entities", async () => {
        expect.assertions(2);

        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([file] as never);

        await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
          changelog: { source: "snapshot" },
        });

        expect(CorePrinter.getPrinter).toHaveBeenCalledTimes(1);
        // The entity link resolver is absent here because the mocked printer
        // leaves the static link options unset.
        expect(changelogStub.renderChangelogPage).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ resolveLink: undefined }),
        );
      });

      test("still writes the changelog page when the printer cannot initialize on the skip path", async () => {
        expect.assertions(4);

        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([file] as never);
        vi.mocked(CorePrinter.getPrinter).mockRejectedValueOnce(
          new Error("bad printer"),
        );
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
          changelog: { source: "snapshot" },
        });

        expect(changelogStub.renderChangelogPage).toHaveBeenCalledTimes(1);
        // No resolver: `Printer.options` may be stale from an earlier run.
        expect(
          changelogStub.renderChangelogPage.mock.calls[0][1].resolveLink,
        ).toBeUndefined();
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("The changelog entities are not linked"),
        );
        warnSpy.mockRestore();
      });

      test("does not initialize the printer on the skip path without a changelog", async () => {
        expect.assertions(1);

        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([file] as never);

        await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
        });

        expect(CorePrinter.getPrinter).not.toHaveBeenCalled();
      });

      test("generates the changelog page even when a diff hook vetoes generation", async () => {
        expect.assertions(4);

        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        mockSchemaCheck({ changed: true });
        getEvents().on(DiffEvents.AFTER_CHECK, (event: DiffCheckEvent) => {
          event.output = false;
        });

        const outcome = await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
          changelog: { source: "snapshot" },
        });

        expect(outcome.skipped).toBe(true);
        expect(changelogStub.generateChangelog).toHaveBeenCalledTimes(1);
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledTimes(1);
        expect(mockRenderer.renderRootTypes).not.toHaveBeenCalled();
      });

      test("skips the changelog page when a vetoing hook sets skipChangelogOnVeto", async () => {
        expect.assertions(4);

        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        mockSchemaCheck({ changed: true });
        getEvents().on(DiffEvents.AFTER_CHECK, (event: DiffCheckEvent) => {
          event.output = false;
          event.data.skipChangelogOnVeto = true;
        });

        const outcome = await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
          changelog: { source: "snapshot" },
        });

        expect(outcome.skipped).toBe(true);
        // Tech lead decision 2C: the hook opted the changelog page into the
        // veto, so neither the changelog page nor the type pages are written.
        expect(changelogStub.generateChangelog).not.toHaveBeenCalled();
        expect(CoreRenderer.writePageOutput).not.toHaveBeenCalled();
        expect(mockRenderer.renderRootTypes).not.toHaveBeenCalled();
      });

      test("still generates the changelog page on a plain diff skip when skipChangelogOnVeto is set without a veto", async () => {
        expect.assertions(4);

        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        mockSchemaCheck({ changed: false });
        vi.mocked(readdir).mockResolvedValue([file] as never);
        getEvents().on(DiffEvents.AFTER_CHECK, (event: DiffCheckEvent) => {
          // The flag alone, without an output veto, must not skip the
          // changelog: it only modifies how a hook veto is honored.
          event.data.skipChangelogOnVeto = true;
        });

        const outcome = await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
          changelog: { source: "snapshot" },
        });

        expect(outcome.skipped).toBe(true);
        expect(changelogStub.generateChangelog).toHaveBeenCalledTimes(1);
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledTimes(1);
        expect(mockRenderer.renderRootTypes).not.toHaveBeenCalled();
      });

      test("accepts a changelog diff module exporting only compareSchemas", async () => {
        expect.assertions(2);

        setupGeneration();

        await generateDocFromSchema({
          ...options,
          changelog: {
            source: "snapshot",
            diff: { module: "@graphql-markdown/diff", method: "SCHEMA-DIFF" },
          },
        });

        expect(changelogStub.generateChangelog).toHaveBeenCalledWith(
          expect.objectContaining({ source: "snapshot" }),
          expect.anything(),
          expect.anything(),
          "temp dir",
          expect.objectContaining({
            compareSchemas: expect.any(Function),
          }),
          {
            cwd: process.cwd(),
            trusted: false,
            isDefaultTmpDir: undefined,
          },
        );
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledTimes(1);
      });

      test("skips the changelog page when the diff module has no compareSchemas export", async () => {
        expect.assertions(2);

        setupGeneration();

        await generateDocFromSchema({
          ...options,
          changelog: {
            source: "snapshot",
            diff: {
              module: MODULE_WITHOUT_COMPARE_SCHEMAS,
              method: "SCHEMA-DIFF",
            },
          },
        });

        // The failure is caught and logged as a warning: the documentation
        // generation itself continues without the changelog page.
        expect(changelogStub.generateChangelog).not.toHaveBeenCalled();
        expect(CoreRenderer.writePageOutput).not.toHaveBeenCalled();
      });

      test("hands the formatter and the front matter setting to the package", async () => {
        expect.assertions(3);

        const formatMDXFrontmatter = vi.fn();
        mdxParserStub.createMDXFormatter = vi.fn().mockReturnValue({});
        mdxParserStub.formatMDXFrontmatter = formatMDXFrontmatter;
        setupGeneration();

        await generateDocFromSchema({
          ...options,
          formatter: "custom-mdx-parser",
          docOptions: { ...options.docOptions, frontMatter: false },
          changelog: { source: "snapshot" },
        });

        expect(changelogStub.renderChangelogPage).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            formatter: expect.objectContaining({
              formatMDXFrontmatter,
            }),
            frontMatter: false,
          }),
        );
        // The package renders the front matter: core never formats it.
        expect(formatMDXFrontmatter).not.toHaveBeenCalled();
        expect(CoreRenderer.writePageOutput).toHaveBeenCalledWith(
          expect.anything(),
          join("output dir", "SCHEMA_CHANGELOG.mdx"),
          "rendered changelog",
          true,
          undefined,
        );
      });

      test("applies the transformRenderedPage hook to the changelog page", async () => {
        expect.assertions(4);

        const transform = vi.fn((text: string) => {
          return `${text} transformed`;
        });
        mdxParserStub.createMDXFormatter = vi.fn().mockReturnValue({});
        mdxParserStub.transformRenderedPage = transform;
        setupGeneration();

        await generateDocFromSchema({
          ...options,
          formatter: "custom-mdx-parser",
          changelog: { source: "snapshot" },
        });

        const call = vi.mocked(CoreRenderer.writePageOutput).mock.calls[0]!;
        expect(call[1]).toBe(join("output dir", "SCHEMA_CHANGELOG.mdx"));
        const boundTransform = call[4];
        expect(boundTransform).toBeTypeOf("function");
        // The bound transform hands the page to the hook with its context.
        expect(boundTransform!("content")).toBe("content transformed");
        expect(transform).toHaveBeenCalledWith("content", {
          filePath: join("output dir", "SCHEMA_CHANGELOG.mdx"),
          outputDir: "output dir",
          baseURL: "base URL",
          linkRoot: "link root",
        });
      });
    });

    describe("schema reference refresh", () => {
      const setup = () => {
        mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);
        vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({} as SchemaMap);
        vi.spyOn(CorePrinter, "getPrinter").mockResolvedValueOnce(
          {} as unknown as typeof IPrinter,
        );
        vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(
          mockRenderer,
        );
      };

      test("updates the reference after a successful SCHEMA-DIFF run", async () => {
        expect.assertions(1);

        setup();
        mockSchemaCheck({
          changed: true,
          module: diffModuleStub({ updateSchemaReference: vi.fn() }),
        });

        await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
        });

        expect(CoreDiff.refreshSchemaReference).toHaveBeenCalledWith(
          expect.anything(),
          "temp dir",
          diffMethodConfig,
          {
            isDefaultTmpDir: undefined,
            schemaLocation: options.schemaLocation,
            quiet: true,
          },
        );
      });

      test("does not update the reference when the module has no updateSchemaReference export", async () => {
        expect.assertions(1);

        setup();
        mockSchemaCheck({ changed: true });

        await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
        });

        expect(CoreDiff.refreshSchemaReference).not.toHaveBeenCalled();
      });

      test.each(["NONE", "FORCE"])(
        "does not update the reference with %s",
        async (method) => {
          expect.assertions(1);

          setup();

          await generateDocFromSchema({
            ...options,
            diffMethod: method as DiffMethod,
          });

          expect(CoreDiff.refreshSchemaReference).not.toHaveBeenCalled();
        },
      );

      test("does not update the reference when post-processing failed", async () => {
        expect.assertions(1);

        setup();
        mockSchemaCheck({
          changed: true,
          module: diffModuleStub({ updateSchemaReference: vi.fn() }),
        });
        getEvents().on(RenderFilesEvents.AFTER_RENDER, () => {
          throw new Error("SUMMARY.md write failed");
        });

        await generateDocFromSchema({
          ...options,
          diffMethod: diffMethodConfig,
        });

        expect(CoreDiff.refreshSchemaReference).not.toHaveBeenCalled();
      });
    });

    test("rejects when the formatter cannot be imported", async () => {
      expect.assertions(1);

      mockSchemaLoad({ getDirective } as unknown as GraphQLSchema);

      await expect(
        generateDocFromSchema({
          ...options,
          formatter: "non-existent-formatter-xyz",
        }),
      ).rejects.toThrow('Cannot load formatter "non-existent-formatter-xyz"');
    });

    test("calls loadMDXModule with formatter option", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      // `loadMDXModule()` is called internally, so instead of spying on it the
      // `formatter` package name is resolved to a virtual module whose
      // `createMDXFormatter()` factory must be invoked for the option to have
      // been honoured.
      const createMDXFormatter = vi.fn().mockReturnValue({});
      mdxParserStub.createMDXFormatter = createMDXFormatter;
      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema({
        ...options,
        formatter: "custom-mdx-parser",
      });

      expect(createMDXFormatter).toHaveBeenCalled();
    });

    test("uses .mdx extension when mdxModule is loaded", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      // The `custom-mdx-parser` virtual module stands in for a loaded MDX
      // module, which is what the internal `loadMDXModule()` call resolves.
      mdxParserStub.createMDXFormatter = vi.fn();
      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      const rendererSpy = vi
        .spyOn(CoreRenderer, "getRenderer")
        .mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema({
        ...options,
        formatter: "custom-mdx-parser",
      });

      // Verify the last argument (mdxExtension) is .mdx
      expect(rendererSpy.mock.calls[0]![0].mdxExtension).toBe(".mdx");
    });

    test("uses custom mdxExtension from mdxModule when provided", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mdxParserStub.createMDXFormatter = vi.fn();
      mdxParserStub.mdxExtension = ".custom";
      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      const rendererSpy = vi
        .spyOn(CoreRenderer, "getRenderer")
        .mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema({
        ...options,
        formatter: "custom-mdx-parser",
      });

      // Verify the last argument (mdxExtension) is the custom extension
      expect(rendererSpy.mock.calls[0]![0].mdxExtension).toBe(".custom");
    });

    test("passes transformRenderedPage from mdxModule to the renderer", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;
      const transform = vi.fn();

      mdxParserStub.createMDXFormatter = vi.fn();
      mdxParserStub.transformRenderedPage = transform;
      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      const rendererSpy = vi
        .spyOn(CoreRenderer, "getRenderer")
        .mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema({
        ...options,
        formatter: "custom-mdx-parser",
      });

      expect(rendererSpy.mock.calls[0]![0].transformRenderedPage).toBe(
        transform,
      );
    });

    test("does not use mdxDeclaration as file extension (regression test)", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      // This simulates a module that has both mdxDeclaration and mdxExtension
      // The code should use mdxExtension, not mdxDeclaration
      mdxParserStub.createMDXFormatter = vi.fn();
      mdxParserStub.mdxExtension = ".mdx";
      mdxParserStub.mdxDeclaration =
        "import { Badge } from '@astrojs/starlight/components';";
      mockSchemaLoad(mockSchema);

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      const rendererSpy = vi
        .spyOn(CoreRenderer, "getRenderer")
        .mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema({
        ...options,
        formatter: "custom-mdx-parser",
      });

      // Should use mdxExtension (.mdx), not mdxDeclaration (the import statement)
      expect(rendererSpy.mock.calls[0]![0].mdxExtension).toBe(".mdx");
    });

    test("calls resolveSkipAndOnlyDirectives with directive options and schema", async () => {
      expect.assertions(1);

      const mockSchema = { getDirective } as unknown as GraphQLSchema;

      mockSchemaLoad(mockSchema);
      // `resolveSkipAndOnlyDirectives()` runs for real: its only dependency is
      // `schema.getDirective()`, so observing that lookup proves the option
      // lists and the loaded schema were handed to it.
      const getDirectiveSpy = vi.spyOn(mockSchema, "getDirective");

      vi.spyOn(GraphQL, "getSchemaMap").mockReturnValueOnce({
        objects: {},
      } as SchemaMap);
      vi.spyOn(CoreRenderer, "getRenderer").mockResolvedValueOnce(mockRenderer);

      await generateDocFromSchema(options);

      expect(getDirectiveSpy.mock.calls).toStrictEqual([
        ...(options.onlyDocDirective as DirectiveName[]).map((name) => {
          return [name];
        }),
        ...(options.skipDocDirective as DirectiveName[]).map((name) => {
          return [name];
        }),
      ]);
    });
  });

  describe("resolveSkipAndOnlyDirectives()", () => {
    const mockSchema = {
      getDirective: vi.fn(),
    } as unknown as GraphQLSchema;

    beforeEach(() => {
      vi.clearAllMocks();
    });

    test("converts single directive name to array for onlyDocDirective", () => {
      expect.assertions(2);

      const directive = new GraphQLDirective({
        name: "testDirective",
        locations: [],
      });
      (mockSchema.getDirective as Mock).mockReturnValue(directive);

      const result = resolveSkipAndOnlyDirectives(
        "testDirective" as DirectiveName,
        undefined,
        mockSchema,
      );

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual([directive]);
    });

    test("converts single directive name to array for skipDocDirective", () => {
      expect.assertions(2);

      const directive = new GraphQLDirective({
        name: "skipDirective",
        locations: [],
      });
      (mockSchema.getDirective as Mock).mockReturnValue(directive);

      const result = resolveSkipAndOnlyDirectives(
        undefined,
        "skipDirective" as DirectiveName,
        mockSchema,
      );

      expect(result).toHaveLength(2);
      expect(result[1]).toEqual([directive]);
    });

    test("handles array of directive names", () => {
      expect.assertions(2);

      const directive1 = new GraphQLDirective({
        name: "directive1",
        locations: [],
      });
      const directive2 = new GraphQLDirective({
        name: "directive2",
        locations: [],
      });
      (mockSchema.getDirective as Mock)
        .mockReturnValueOnce(directive1)
        .mockReturnValueOnce(directive2);

      const result = resolveSkipAndOnlyDirectives(
        ["directive1", "directive2"] as DirectiveName[],
        undefined,
        mockSchema,
      );

      expect(result[0]).toHaveLength(2);
      expect(result[0]).toEqual([directive1, directive2]);
    });

    test("handles undefined onlyDocDirective", () => {
      expect.assertions(1);

      const result = resolveSkipAndOnlyDirectives(
        undefined,
        undefined,
        mockSchema,
      );

      expect(result[0]).toEqual([]);
    });

    test("handles undefined skipDocDirective", () => {
      expect.assertions(1);

      const result = resolveSkipAndOnlyDirectives(
        undefined,
        undefined,
        mockSchema,
      );

      expect(result[1]).toEqual([]);
    });

    test("handles both directives as undefined", () => {
      expect.assertions(2);

      const result = resolveSkipAndOnlyDirectives(
        undefined,
        undefined,
        mockSchema,
      );

      expect(result[0]).toEqual([]);
      expect(result[1]).toEqual([]);
    });

    test("looks up directives in schema", () => {
      expect.assertions(2);

      const directive = new GraphQLDirective({
        name: "testDirective",
        locations: [],
      });
      (mockSchema.getDirective as Mock).mockReturnValue(directive);

      resolveSkipAndOnlyDirectives(
        "testDirective" as DirectiveName,
        undefined,
        mockSchema,
      );

      expect(mockSchema.getDirective).toHaveBeenCalledWith("testDirective");
      expect(mockSchema.getDirective).toHaveBeenCalledTimes(1);
    });

    test("filters out directives not found in schema", () => {
      expect.assertions(1);

      (mockSchema.getDirective as Mock).mockReturnValue(undefined);

      const result = resolveSkipAndOnlyDirectives(
        "nonExistentDirective" as DirectiveName,
        undefined,
        mockSchema,
      );

      expect(result[0]).toEqual([]);
    });

    test("returns empty array when directive not in schema", () => {
      expect.assertions(1);

      (mockSchema.getDirective as Mock).mockReturnValue(undefined);

      const result = resolveSkipAndOnlyDirectives(
        ["missing1", "missing2"] as DirectiveName[],
        undefined,
        mockSchema,
      );

      expect(result[0]).toEqual([]);
    });

    test("returns tuple of two arrays", () => {
      expect.assertions(3);

      const result = resolveSkipAndOnlyDirectives(
        undefined,
        undefined,
        mockSchema,
      );

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(2);
      expect(
        result.every((item) => {
          return Array.isArray(item);
        }),
      ).toBe(true);
    });

    test("correctly separates only vs skip directives", () => {
      expect.assertions(2);

      const onlyDirective = new GraphQLDirective({
        name: "onlyDirective",
        locations: [],
      });
      const skipDirective = new GraphQLDirective({
        name: "skipDirective",
        locations: [],
      });
      (mockSchema.getDirective as Mock)
        .mockReturnValueOnce(onlyDirective)
        .mockReturnValueOnce(skipDirective);

      const result = resolveSkipAndOnlyDirectives(
        "onlyDirective" as DirectiveName,
        "skipDirective" as DirectiveName,
        mockSchema,
      );

      expect(result[0]).toEqual([onlyDirective]);
      expect(result[1]).toEqual([skipDirective]);
    });

    test("handles empty directive arrays", () => {
      expect.assertions(2);

      const result = resolveSkipAndOnlyDirectives(
        [] as DirectiveName[],
        [] as DirectiveName[],
        mockSchema,
      );

      expect(result[0]).toEqual([]);
      expect(result[1]).toEqual([]);
    });

    test("handles mixed valid/invalid directive names", () => {
      expect.assertions(1);

      const validDirective = new GraphQLDirective({
        name: "valid",
        locations: [],
      });
      (mockSchema.getDirective as Mock)
        .mockReturnValueOnce(validDirective)
        .mockReturnValueOnce(undefined)
        .mockReturnValueOnce(validDirective);

      const result = resolveSkipAndOnlyDirectives(
        ["valid", "invalid", "valid"] as DirectiveName[],
        undefined,
        mockSchema,
      );

      expect(result[0]).toEqual([validDirective, validDirective]);
    });
  });

  describe("loadMDXModule()", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    test("returns undefined when mdxParser is null", async () => {
      expect.assertions(2);

      const result = await loadMDXModule(null);

      expect(result).toBeUndefined();
      expect(console.warn).not.toHaveBeenCalled();
    });

    test("returns undefined when mdxParser is undefined", async () => {
      expect.assertions(2);

      const result = await loadMDXModule(undefined);

      expect(result).toBeUndefined();
      expect(console.warn).not.toHaveBeenCalled();
    });

    test("throws on import error", async () => {
      expect.assertions(1);

      const invalidModule = "non-existent-module-xyz" as PackageName;

      await expect(loadMDXModule(invalidModule)).rejects.toThrow(
        `Cannot load formatter "${invalidModule}"`,
      );
    });

    test("loads a relative formatter path from the current working directory", async () => {
      expect.assertions(2);

      const projectDir = await mkdtemp(join(tmpdir(), "gqlmd-formatter-"));
      try {
        await mkdir(join(projectDir, "lib"));
        await writeFile(
          join(projectDir, "lib", "custom-mdx.mjs"),
          'export const mdxExtension = ".md";\n',
        );
        vi.spyOn(process, "cwd").mockReturnValue(projectDir);
        const warnSpy = vi.spyOn(console, "warn");

        const result = await loadMDXModule("./lib/custom-mdx.mjs");

        expect(result).toHaveProperty("mdxExtension", ".md");
        expect(warnSpy).not.toHaveBeenCalled();
      } finally {
        vi.mocked(process.cwd).mockRestore();
        await rm(projectDir, { recursive: true, force: true });
      }
    });
  });

  describe("getFormatterFromMDXModule()", () => {
    test("returns undefined when mdxModule is null", () => {
      expect.assertions(1);

      const result = getFormatterFromMDXModule(null);

      expect(result).toBeUndefined();
    });

    test("returns undefined when mdxModule is undefined", () => {
      expect.assertions(1);

      const result = getFormatterFromMDXModule(undefined);

      expect(result).toBeUndefined();
    });

    test("returns undefined when mdxModule is not an object", () => {
      expect.assertions(1);

      const result = getFormatterFromMDXModule("not an object");

      expect(result).toBeUndefined();
    });

    test("uses createMDXFormatter factory if available", () => {
      expect.assertions(2);

      const mockFormatter = {
        formatMDXBadge: vi.fn(),
        formatMDXAdmonition: vi.fn(),
      };
      const createMDXFormatter = vi.fn().mockReturnValue(mockFormatter);
      const mdxModule = { createMDXFormatter };

      const result = getFormatterFromMDXModule(mdxModule, {
        generatorFrameworkName: "test",
      });

      expect(createMDXFormatter).toHaveBeenCalledWith({
        generatorFrameworkName: "test",
      });
      expect(result).toBe(mockFormatter);
    });

    test("uses createMDXFormatter from default export (ESM)", () => {
      expect.assertions(2);

      const mockFormatter = {
        formatMDXBadge: vi.fn(),
      };
      const createMDXFormatter = vi.fn().mockReturnValue(mockFormatter);
      const mdxModule = { default: { createMDXFormatter } };

      const result = getFormatterFromMDXModule(mdxModule);

      expect(createMDXFormatter).toHaveBeenCalled();
      expect(result).toBe(mockFormatter);
    });

    test("detects individual formatter functions from module", () => {
      expect.assertions(3);

      const formatMDXBadge = vi.fn();
      const formatMDXAdmonition = vi.fn();
      const mdxModule = { formatMDXBadge, formatMDXAdmonition };

      const result = getFormatterFromMDXModule(mdxModule);

      expect(result).toBeDefined();
      expect(result!.formatMDXBadge).toBe(formatMDXBadge);
      expect(result!.formatMDXAdmonition).toBe(formatMDXAdmonition);
    });

    test("detects individual formatter functions from default export", () => {
      expect.assertions(2);

      const formatMDXBullet = vi.fn();
      const mdxModule = { default: { formatMDXBullet } };

      const result = getFormatterFromMDXModule(mdxModule);

      expect(result).toBeDefined();
      expect(result!.formatMDXBullet).toBe(formatMDXBullet);
    });

    test("returns undefined when no formatter functions are found", () => {
      expect.assertions(1);

      const mdxModule = { mdxDeclaration: "import something;" };

      const result = getFormatterFromMDXModule(mdxModule);

      expect(result).toBeUndefined();
    });

    test("own functions override the factory ones, others come from the factory", () => {
      expect.assertions(4);

      const factoryBadge = vi.fn();
      const factoryBullet = vi.fn();
      const createMDXFormatter = vi.fn().mockReturnValue({
        formatMDXBadge: factoryBadge,
        formatMDXBullet: factoryBullet,
      });
      const individualBadge = vi.fn();
      const mdxModule = {
        createMDXFormatter,
        formatMDXBadge: individualBadge,
      };

      const result = getFormatterFromMDXModule(mdxModule);

      expect(createMDXFormatter).toHaveBeenCalled();
      expect(result!.formatMDXBadge).toBe(individualBadge);
      expect(result!.formatMDXBullet).toBe(factoryBullet);
      expect(result!.formatMDXBadge).not.toBe(factoryBadge);
    });

    test("own function on default export overrides factory on default export", () => {
      expect.assertions(2);

      const factoryBullet = vi.fn();
      const createMDXFormatter = vi.fn().mockReturnValue({
        formatMDXBadge: vi.fn(),
        formatMDXBullet: factoryBullet,
      });
      const individualBadge = vi.fn();
      const mdxModule = {
        default: { createMDXFormatter, formatMDXBadge: individualBadge },
      };

      const result = getFormatterFromMDXModule(mdxModule);

      expect(result!.formatMDXBadge).toBe(individualBadge);
      expect(result!.formatMDXBullet).toBe(factoryBullet);
    });

    test("detects all 10 formatter function types", () => {
      expect.assertions(11);

      const mdxModule = {
        formatMDXBadge: vi.fn(),
        formatMDXAdmonition: vi.fn(),
        formatMDXBullet: vi.fn(),
        formatMDXDetails: vi.fn(),
        formatMDXFrontmatter: vi.fn(),
        formatMDXLink: vi.fn(),
        formatMDXNameEntity: vi.fn(),
        formatMDXPermalink: vi.fn(),
        formatMDXSpecifiedByLink: vi.fn(),
        formatMDXTitle: vi.fn(),
      };

      const result = getFormatterFromMDXModule(mdxModule);

      expect(result).toBeDefined();
      expect(result!.formatMDXBadge).toBe(mdxModule.formatMDXBadge);
      expect(result!.formatMDXAdmonition).toBe(mdxModule.formatMDXAdmonition);
      expect(result!.formatMDXBullet).toBe(mdxModule.formatMDXBullet);
      expect(result!.formatMDXDetails).toBe(mdxModule.formatMDXDetails);
      expect(result!.formatMDXFrontmatter).toBe(mdxModule.formatMDXFrontmatter);
      expect(result!.formatMDXLink).toBe(mdxModule.formatMDXLink);
      expect(result!.formatMDXNameEntity).toBe(mdxModule.formatMDXNameEntity);
      expect(result!.formatMDXPermalink).toBe(mdxModule.formatMDXPermalink);
      expect(result!.formatMDXSpecifiedByLink).toBe(
        mdxModule.formatMDXSpecifiedByLink,
      );
      expect(result!.formatMDXTitle).toBe(mdxModule.formatMDXTitle);
    });
  });

  describe("getMDXModuleProperty()", () => {
    test("returns undefined when mdxModule is undefined", () => {
      expect.assertions(1);

      const result = getMDXModuleProperty(undefined, "mdxDeclaration");

      expect(result).toBeUndefined();
    });

    test("returns undefined when mdxModule is null", () => {
      expect.assertions(1);

      const result = getMDXModuleProperty(null, "mdxDeclaration");

      expect(result).toBeUndefined();
    });

    test("returns undefined when mdxModule is not an object", () => {
      expect.assertions(1);

      const result = getMDXModuleProperty("string", "mdxDeclaration");

      expect(result).toBeUndefined();
    });

    test("returns property value when property exists directly on module", () => {
      expect.assertions(1);

      const mdxDeclaration = "import { Component } from 'react';";
      const mdxModule = { mdxDeclaration };

      const result = getMDXModuleProperty<string>(mdxModule, "mdxDeclaration");

      expect(result).toBe(mdxDeclaration);
    });

    test("returns property value when property exists on module.default (ESM)", () => {
      expect.assertions(1);

      const mdxDeclaration =
        "import { Aside } from '@astrojs/starlight/components';";
      const mdxModule = { default: { mdxDeclaration } };

      const result = getMDXModuleProperty<string>(mdxModule, "mdxDeclaration");

      expect(result).toBe(mdxDeclaration);
    });

    test("prefers direct property over module.default property", () => {
      expect.assertions(1);

      const directValue = "direct value";
      const defaultValue = "default value";
      const mdxModule = {
        mdxDeclaration: directValue,
        default: { mdxDeclaration: defaultValue },
      };

      const result = getMDXModuleProperty<string>(mdxModule, "mdxDeclaration");

      expect(result).toBe(directValue);
    });

    test("returns undefined when property does not exist", () => {
      expect.assertions(1);

      const mdxModule = { otherProperty: "value" };

      const result = getMDXModuleProperty<string>(mdxModule, "mdxDeclaration");

      expect(result).toBeUndefined();
    });

    test("works with mdxExtension property", () => {
      expect.assertions(1);

      const mdxExtension = ".mdx";
      const mdxModule = { mdxExtension };

      const result = getMDXModuleProperty<string>(mdxModule, "mdxExtension");

      expect(result).toBe(mdxExtension);
    });

    test("works with mdxExtension from module.default", () => {
      expect.assertions(1);

      const mdxExtension = ".custom";
      const mdxModule = { default: { mdxExtension } };

      const result = getMDXModuleProperty<string>(mdxModule, "mdxExtension");

      expect(result).toBe(mdxExtension);
    });
  });

  describe("loadGraphqlSchema()", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    test("returns schema when loaders succeed", async () => {
      expect.assertions(1);

      const mockSchema = {} as GraphQLSchema;
      vi.spyOn(GraphQL, "getDocumentLoaders").mockResolvedValueOnce(
        {} as LoadSchemaOptions,
      );
      vi.spyOn(GraphQL, "loadSchema").mockResolvedValueOnce(mockSchema);

      const result = await loadGraphqlSchema("schema.graphql", undefined);

      expect(result).toBe(mockSchema);
    });

    test("returns undefined when loaders cannot be initialized", async () => {
      expect.assertions(1);

      vi.spyOn(GraphQL, "getDocumentLoaders").mockResolvedValueOnce(undefined);

      const result = await loadGraphqlSchema("schema.graphql", undefined);

      expect(result).toBeUndefined();
    });

    test("logs error message when loaders fail", async () => {
      expect.assertions(1);

      const errorSpy = vi.spyOn(console, "error");
      vi.spyOn(GraphQL, "getDocumentLoaders").mockResolvedValueOnce(undefined);

      await loadGraphqlSchema("schema.graphql", undefined);

      expect(errorSpy).toHaveBeenCalledWith(
        `An error occurred while loading GraphQL loader.\nCheck your dependencies and configuration.`,
      );
    });

    test("passes loadersList to getDocumentLoaders", async () => {
      expect.assertions(1);

      const loadersList = { documents: "**/*.graphql" };
      const getLoadersSpy = vi
        .spyOn(GraphQL, "getDocumentLoaders")
        .mockResolvedValueOnce({} as LoadSchemaOptions);
      vi.spyOn(GraphQL, "loadSchema").mockResolvedValueOnce(
        {} as GraphQLSchema,
      );

      await loadGraphqlSchema("schema.graphql", loadersList);

      expect(getLoadersSpy).toHaveBeenCalledWith(loadersList);
    });

    test("passes schemaLocation to loadSchema", async () => {
      expect.assertions(1);

      const schemaLocation = "http://example.com/schema.graphql";
      const loaders = {} as LoadSchemaOptions;
      vi.spyOn(GraphQL, "getDocumentLoaders").mockResolvedValueOnce(loaders);
      const loadSchemaSpy = vi
        .spyOn(GraphQL, "loadSchema")
        .mockResolvedValueOnce({} as GraphQLSchema);

      await loadGraphqlSchema(schemaLocation, undefined);

      expect(loadSchemaSpy).toHaveBeenCalledWith(schemaLocation, loaders);
    });
  });

  describe("getSchemaDifferences()", () => {
    const mockSchema = {} as GraphQLSchema;
    const schemaLocation = "schema.graphql";
    const tmpDir = "/tmp";
    const diffConfig: DiffMethodConfig = {
      module: "@graphql-markdown/diff",
      method: "SCHEMA-DIFF",
    };

    beforeEach(() => {
      vi.clearAllMocks();
      vi.spyOn(console, "info").mockImplementation(() => {});
      vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    test.each([
      ["NONE", DiffMethod.NONE],
      ["FORCE", DiffMethod.FORCE],
      ["undefined", undefined],
      ["null", null],
    ])(
      "returns changed: true without calling checkSchemaChanges when diffMethod is %s",
      async (_label, diffMethod) => {
        expect.assertions(2);

        const checkSpy = vi.spyOn(CoreDiff, "checkSchemaChanges");

        const result = await getSchemaDifferences(
          mockSchema,
          schemaLocation,
          diffMethod,
          tmpDir,
        );

        expect(result).toStrictEqual({ changed: true });
        expect(checkSpy).not.toHaveBeenCalled();
      },
    );

    test("calls checkSchemaChanges when diffMethod is a diff module config", async () => {
      expect.assertions(2);

      const module = diffModuleStub();
      const checkSpy = vi
        .spyOn(CoreDiff, "checkSchemaChanges")
        .mockResolvedValueOnce({ changed: true, module } as SchemaChangeCheck);

      const result = await getSchemaDifferences(
        mockSchema,
        schemaLocation,
        diffConfig,
        tmpDir,
      );

      expect(checkSpy).toHaveBeenCalledWith(mockSchema, tmpDir, diffConfig, {
        schemaLocation,
        isDefaultTmpDir: false,
      });
      expect(result).toStrictEqual({
        changed: true,
        changes: undefined,
        diffModule: module,
        diffConfig,
      });
    });

    test("a legacy string diffMethod does no comparison and always regenerates", async () => {
      expect.assertions(2);

      const checkSpy = vi.spyOn(CoreDiff, "checkSchemaChanges");

      const result = await getSchemaDifferences(
        mockSchema,
        schemaLocation,
        "SCHEMA-DIFF" as DiffMethod,
        tmpDir,
      );

      expect(checkSpy).not.toHaveBeenCalled();
      expect(result.changed).toBe(true);
    });

    test("forwards the changes reported by the diff module", async () => {
      expect.assertions(1);

      const changes = [
        {
          type: "FIELD_REMOVED",
          message: "Field 'a' was removed",
          criticality: { level: "BREAKING" },
        },
      ];
      vi.spyOn(CoreDiff, "checkSchemaChanges").mockResolvedValueOnce({
        changed: true,
        changes,
        module: diffModuleStub(),
      } as SchemaChangeCheck);

      const result = await getSchemaDifferences(
        mockSchema,
        schemaLocation,
        diffConfig,
        tmpDir,
      );

      expect(result.changes).toStrictEqual(changes);
    });

    // The "no changes" row is the #3829 regression guard: the generator logs
    // it, getSchemaDifferences must not log a second time.
    test.each([true, false])(
      "does not log (the generator logs it) when checkSchemaChanges is %s",
      async (changed) => {
        expect.assertions(1);

        vi.spyOn(CoreDiff, "checkSchemaChanges").mockResolvedValueOnce({
          changed,
          module: diffModuleStub(),
        } as SchemaChangeCheck);
        const infoSpy = vi.spyOn(console, "info");

        await getSchemaDifferences(
          mockSchema,
          schemaLocation,
          diffConfig,
          tmpDir,
        );

        expect(infoSpy).not.toHaveBeenCalled();
      },
    );

    test("does not log when changes detected", async () => {
      expect.assertions(1);

      vi.spyOn(CoreDiff, "checkSchemaChanges").mockResolvedValueOnce({
        changed: true,
        module: diffModuleStub(),
      } as SchemaChangeCheck);
      const infoSpy = vi.spyOn(console, "info");

      await getSchemaDifferences(
        mockSchema,
        schemaLocation,
        diffConfig,
        tmpDir,
      );

      expect(infoSpy).not.toHaveBeenCalled();
    });

    test("passes correct parameters to checkSchemaChanges", async () => {
      expect.assertions(2);

      const checkSpy = vi
        .spyOn(CoreDiff, "checkSchemaChanges")
        .mockResolvedValueOnce({
          changed: true,
          module: diffModuleStub(),
        } as SchemaChangeCheck)
        .mockResolvedValueOnce({
          changed: true,
          module: diffModuleStub(),
        } as SchemaChangeCheck);

      await getSchemaDifferences(
        mockSchema,
        schemaLocation,
        diffConfig,
        tmpDir,
      );

      expect(checkSpy).toHaveBeenCalledWith(mockSchema, tmpDir, diffConfig, {
        schemaLocation,
        isDefaultTmpDir: false,
      });

      await getSchemaDifferences(
        mockSchema,
        schemaLocation,
        diffConfig,
        tmpDir,
        true,
      );

      expect(checkSpy).toHaveBeenCalledWith(mockSchema, tmpDir, diffConfig, {
        schemaLocation,
        isDefaultTmpDir: true,
      });
    });

    test("returns changed: false when checkSchemaChanges reports no changes", async () => {
      expect.assertions(1);

      const module = diffModuleStub();
      vi.spyOn(CoreDiff, "checkSchemaChanges").mockResolvedValueOnce({
        changed: false,
        module,
      } as SchemaChangeCheck);

      const result = await getSchemaDifferences(
        mockSchema,
        schemaLocation,
        diffConfig,
        tmpDir,
      );

      expect(result).toStrictEqual({
        changed: false,
        changes: undefined,
        diffModule: module,
        diffConfig,
      });
    });
  });
});
