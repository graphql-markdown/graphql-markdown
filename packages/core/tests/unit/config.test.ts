import type {
  ClassName,
  CliOptions,
  ConfigOptions,
  Decorators,
  DiffMethodConfig,
  DirectiveName,
  ExtensionProjectConfig,
  Maybe,
  PackageName,
  TypeDeprecatedOption,
  TypeDiffMethod,
  TypeHierarchyType,
  TypeHierarchyValueType,
} from "@graphql-markdown/types";

import { join } from "node:path";

import {
  assertSupportedOptions,
  buildConfig,
  DEFAULT_HIERARCHY,
  ASSET_HOMEPAGE_LOCATION,
  DEFAULT_OPTIONS,
  DiffMethod,
  getChangelogOption,
  getDiffMethod,
  getForcedDiffMethod,
  getDocDirective,
  getDocOptions,
  getOnlyDocDirectives,
  getSkipDocDirectives,
  getTypeHierarchyOption,
  getVisibilityDirectives,
  parseDeprecatedDocOptions,
  parseDeprecatedPrintTypeOptions,
  parseGroupByOption,
  parseHomepageOption,
  TypeHierarchy,
  getDecoratorsOption,
  validateModuleSpecifier,
  validateModuleSpecifierScheme,
} from "../../src/config";

import * as graphqlConfigModule from "../../src/graphql-config";

vi.mock(
  "@graphql-markdown/logger",
  async (importOriginal): Promise<unknown> => {
    return {
      __esModule: true,
      ...(await importOriginal<Record<string, unknown>>()),
      log: vi.fn(),
      LogLevel: { debug: "debug", warn: "warn", info: "info", error: "error" },
    };
  },
);
import { log } from "@graphql-markdown/logger";

vi.mock("@graphql-markdown/utils");
import * as utils from "@graphql-markdown/utils";

vi.mock("../../src/graphql-config");

describe("config", () => {
  beforeAll(() => {
    Object.assign(globalThis, { logger: globalThis.console });
  });

  beforeEach(async () => {
    // utils is auto-mocked, the default folder resolution is the real one
    const actual = await vi.importActual<typeof utils>(
      "@graphql-markdown/utils",
    );
    vi.mocked(utils.getDefaultDiffDir).mockImplementation(
      actual.getDefaultDiffDir,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  afterAll(() => {
    delete (globalThis as { logger?: unknown }).logger;
  });

  describe("getSkipDocDirectives", () => {
    test("returns a list of directive names", () => {
      expect.hasAssertions();

      expect(
        getSkipDocDirectives(
          { skip: ["@noDoc" as DirectiveName] },
          { skipDocDirective: ["@deprecated" as DirectiveName] },
        ),
      ).toStrictEqual(["noDoc", "deprecated"]);
    });

    test("supports string as input", () => {
      expect.hasAssertions();

      expect(
        getSkipDocDirectives({ skip: "@noDoc" as DirectiveName }, undefined),
      ).toStrictEqual(["noDoc"]);
    });

    test.each([
      {
        location: "configFileOpts",
        options: {
          cliOpt: undefined,
          configFileOpts: {
            printTypeOptions: { deprecated: "skip" as TypeDeprecatedOption },
          },
        },
      },
      {
        location: "configFileOpts",
        options: {
          cliOpt: { deprecated: "skip" },
          configFileOpts: {
            printTypeOptions: { deprecated: "group" as TypeDeprecatedOption },
          },
        },
      },
    ])("supports deprecated skip option in $location", ({ options }) => {
      expect.hasAssertions();

      expect(
        getSkipDocDirectives(
          options.cliOpt as CliOptions,
          options.configFileOpts as Maybe<
            Pick<ConfigOptions, "printTypeOptions" | "skipDocDirective">
          >,
        ),
      ).toStrictEqual(["deprecated"]);
    });

    // Test for StringLiteral mutations (line 346, 403, etc.)
    test("handles empty string directive correctly", () => {
      expect.hasAssertions();

      // Should reject empty string directives
      expect(() => {
        getSkipDocDirectives({ skip: "" as DirectiveName }, undefined);
      }).toThrow();
    });
  });

  describe("getOnlyDocDirectives", () => {
    test("returns a list of directive names", () => {
      expect.hasAssertions();

      expect(
        getOnlyDocDirectives(
          { only: ["@public" as DirectiveName] },
          { onlyDocDirective: ["@admin" as DirectiveName] },
        ),
      ).toStrictEqual(["public", "admin"]);
    });

    test("supports string as input", () => {
      expect.hasAssertions();

      expect(
        getOnlyDocDirectives({ only: "@public" as DirectiveName }, undefined),
      ).toStrictEqual(["public"]);
    });
  });

  describe("getVisibilityDirectives", () => {
    test("returns a list of skip and only directive names", () => {
      expect.hasAssertions();

      expect(
        getVisibilityDirectives(
          {
            only: ["@public" as DirectiveName],
            skip: ["@noDoc" as DirectiveName],
          },
          {
            onlyDocDirective: ["@admin" as DirectiveName],
            skipDocDirective: ["@deprecated" as DirectiveName],
          },
        ),
      ).toStrictEqual({
        onlyDocDirective: ["public", "admin"],
        skipDocDirective: ["noDoc", "deprecated"],
      });
    });

    test("throws an errors if a directive is declared both as only and skip", () => {
      expect.hasAssertions();

      expect(() => {
        return getVisibilityDirectives(
          {
            only: ["@admin" as DirectiveName],
          },
          {
            skipDocDirective: ["@admin" as DirectiveName],
          },
        );
      }).toThrow(Error);
    });
  });

  describe("getDocDirective", () => {
    test("returns a directive name", () => {
      expect.hasAssertions();

      expect(getDocDirective("@noDoc" as DirectiveName)).toBe("noDoc");
    });

    test("throws an error if not a string", () => {
      expect.hasAssertions();

      expect(() => {
        return getDocDirective({} as unknown as DirectiveName);
      }).toThrow(Error);
    });

    test("throws an error if format is not a directive", () => {
      expect.hasAssertions();

      expect(() => {
        return getDocDirective("+NotADirective@" as DirectiveName);
      }).toThrow(`Invalid "+NotADirective@"`);
    });

    test.each([
      ["example"],
      ["@example!"],
      [" @example"],
      ["@example "],
      ["prefix@example"],
      ["@test()"],
      ["@test(param|=)"],
      ["@test(|=default)"],
      ["@test(param|default)"],
    ])(
      "correctly handles regex patterns for directive parsing",
      (directive) => {
        expect.hasAssertions();

        expect(() => {
          return getDocDirective(directive as DirectiveName);
        }).toThrow(`Invalid "${directive}"`);
      },
    );

    // Test for StringLiteral mutations (various lines)
    test("handles empty string directive correctly", () => {
      expect.hasAssertions();

      // Should reject empty string directives
      expect(() => {
        getDocDirective("" as DirectiveName);
      }).toThrow();
    });
  });

  describe("assertSupportedOptions()", () => {
    test("throws for an unknown key and names it", () => {
      expect.assertions(1);

      expect(() => {
        return assertSupportedOptions({ foo: 1 });
      }).toThrow('Unsupported setting "foo"');
    });

    test("names every unknown key in a single error", () => {
      expect.assertions(1);

      expect(() => {
        return assertSupportedOptions({
          foo: 1,
          baseURL: ".",
          bar: 2,
          mdxParser: "./parser.js",
        });
      }).toThrow('Unsupported settings "foo", "bar", "mdxParser". See');
    });

    test.each([
      ["fromatter", "formatter"],
      ["baseUrl", "baseURL"],
      ["linkroot", "linkRoot"],
      ["pretyy", "pretty"],
      ["frce", "force"],
    ])("suggests the closest setting for the typo %s", (typo, setting) => {
      expect.assertions(1);

      expect(() => {
        return assertSupportedOptions({ [typo]: true });
      }).toThrow(
        `Unsupported setting "${typo}" (did you mean "${setting}"?). See`,
      );
    });

    test("suggests settings only for likely typos", () => {
      expect.assertions(1);

      expect(() => {
        return assertSupportedOptions({ fromatter: "x", foo: 1 });
      }).toThrow(
        'Unsupported settings "fromatter" (did you mean "formatter"?), "foo". See',
      );
    });

    test.each(["customDirective", "mdxParser"])(
      "throws for the removed option %s as an unknown key",
      (name) => {
        expect.assertions(1);

        expect(() => {
          return assertSupportedOptions({ [name]: {} });
        }).toThrow(`Unsupported setting "${name}". See`);
      },
    );

    test("accepts every known key", () => {
      expect.assertions(1);

      const known = Object.fromEntries(
        [
          "baseURL",
          "decorators",
          "diffMethod",
          "docOptions",
          "force",
          "formatter",
          "groupByDirective",
          "homepage",
          "id",
          "linkRoot",
          "loaders",
          "metatags",
          "onlyDocDirective",
          "outputAdapter",
          "pretty",
          "printTypeOptions",
          "rootPath",
          "schema",
          "skipDocDirective",
          "telemetry",
          "tmpDir",
        ].map((key) => {
          return [key, true];
        }),
      );

      expect(() => {
        return assertSupportedOptions(known);
      }).not.toThrow();
    });

    test("accepts the keys added by graphql-config", () => {
      expect.assertions(1);

      expect(() => {
        return assertSupportedOptions({
          schema: "a",
          documents: [],
          include: [],
          exclude: [],
        });
      }).not.toThrow();
    });
  });

  describe("buildConfig()", () => {
    test("preserves the methods of a class based outputAdapter", async () => {
      expect.assertions(2);

      class TestOutputAdapter {
        public readonly writes = new Map<string, string>();
        async writeFile(filePath: string, content: string): Promise<void> {
          this.writes.set(filePath, content);
        }
        async readFile(filePath: string): Promise<string | undefined> {
          return this.writes.get(filePath);
        }
      }
      const outputAdapter = new TestOutputAdapter();

      const config = await buildConfig({ outputAdapter }, undefined, undefined);

      // deepmerge would rebuild it as a prototype-less copy, dropping writeFile
      expect(config.outputAdapter).toBe(outputAdapter);
      expect(typeof config.outputAdapter!.writeFile).toBe("function");
    });

    test("rejects a config with an unknown option", async () => {
      expect.assertions(1);

      await expect(
        buildConfig({ foo: 1 } as unknown as ConfigOptions),
      ).rejects.toThrow('Unsupported setting "foo"');
    });

    test("returns default options is no config set", async () => {
      expect.hasAssertions();

      const config = await buildConfig(undefined, undefined);

      expect(config).toEqual(
        expect.objectContaining({
          baseURL: DEFAULT_OPTIONS.baseURL,
          diffMethod: DEFAULT_OPTIONS.diffMethod,
          docOptions: {
            ...DEFAULT_OPTIONS.docOptions,
            generatorFrameworkName: undefined,
            generatorFrameworkVersion: undefined,
          },
          groupByDirective: DEFAULT_OPTIONS.groupByDirective,
          force: DEFAULT_OPTIONS.force,
          homepageLocation: DEFAULT_OPTIONS.homepage,
          id: DEFAULT_OPTIONS.id,
          linkRoot: DEFAULT_OPTIONS.linkRoot,
          loaders: DEFAULT_OPTIONS.loaders,
          metatags: DEFAULT_OPTIONS.metatags,
          outputAdapter: undefined,
          outputDir: join(DEFAULT_OPTIONS.rootPath!, DEFAULT_OPTIONS.baseURL!),
          onlyDocDirective: DEFAULT_OPTIONS.onlyDocDirective,
          prettify: DEFAULT_OPTIONS.pretty,
          printTypeOptions: {
            ...DEFAULT_OPTIONS.printTypeOptions,
            hierarchy: DEFAULT_HIERARCHY,
          },
          schemaLocation: DEFAULT_OPTIONS.schema,
          skipDocDirective: DEFAULT_OPTIONS.skipDocDirective,
          isDefaultTmpDir: true,
          tmpDir: expect.stringContaining("graphql-markdown"),
        }),
      );
    });

    test("override default options is config set in docusaurus", async () => {
      expect.hasAssertions();

      const configFileOpts: ConfigOptions = {
        baseURL: "docs/schema",
        schema: "assets/my-schema.graphql",
        rootPath: "output",
        linkRoot: "/docs",
        homepage: "assets/my-homepage.md",
        diffMethod: "NO-DIFF" as TypeDiffMethod,
        tmpDir: "./tmp",
        loaders: {
          ["UrlLoader" as ClassName]:
            "@graphql-tools/url-loader" as PackageName,
        },
        groupByDirective: {
          directive: "doc" as DirectiveName,
          fallback: "Common",
          field: "category",
        },
        pretty: true,
        docOptions: {
          index: false,
          frontMatter: { draft: true },
          generatorFrameworkName: undefined,
          generatorFrameworkVersion: undefined,
          sectionHeaderId: false,
        },
        printTypeOptions: {
          deprecated: "group",
          exampleSection: { directive: "example" },
          hierarchy: TypeHierarchy.ENTITY,
          parentTypePrefix: false,
          typeBadges: false,
        },
        skipDocDirective: ["@noDoc" as DirectiveName],
      };

      const config = await buildConfig(configFileOpts, undefined);

      expect(config).toStrictEqual({
        baseURL: configFileOpts.baseURL,
        decorators: DEFAULT_OPTIONS.decorators,
        // The legacy string form resolves to the object form naming the
        // implicitly loaded `@graphql-markdown/diff` module.
        diffMethod: {
          module: "@graphql-markdown/diff",
          method: "NO-DIFF",
        },
        docOptions: {
          ...configFileOpts.docOptions,
          categorySort: DEFAULT_OPTIONS.docOptions!.categorySort,
          generatorFrameworkName: undefined,
          generatorFrameworkVersion: undefined,
          frontMatter: { draft: true },
        },
        groupByDirective: configFileOpts.groupByDirective,
        force: DEFAULT_OPTIONS.force,
        homepageLocation: configFileOpts.homepage,
        id: DEFAULT_OPTIONS.id,
        linkRoot: configFileOpts.linkRoot,
        loaders: configFileOpts.loaders,
        formatter: undefined,
        metatags: DEFAULT_OPTIONS.metatags,
        outputAdapter: undefined,
        outputDir: join(configFileOpts.rootPath!, configFileOpts.baseURL!),
        onlyDocDirective: DEFAULT_OPTIONS.onlyDocDirective,
        prettify: configFileOpts.pretty,
        printTypeOptions: {
          ...configFileOpts.printTypeOptions,
          hierarchy: { entity: {} },
        },
        schemaLocation: configFileOpts.schema,
        skipDocDirective: ["noDoc"],
        telemetryContext: { option: undefined, trigger: undefined },
        isDefaultTmpDir: false,
        tmpDir: configFileOpts.tmpDir,
      });
    });

    test("override config set in docusaurus if cli options set", async () => {
      expect.hasAssertions();

      const configFileOpts: ConfigOptions = {
        baseURL: "docs/schema",
        schema: "assets/my-schema.graphql",
        rootPath: "output",
        linkRoot: "/docs",
        homepage: "assets/my-homepage.md",
        diffMethod: "NO-DIFF" as TypeDiffMethod,
        tmpDir: "./tmp",
        loaders: {
          ["UrlLoader" as ClassName]:
            "@graphql-tools/url-loader" as PackageName,
        },
        groupByDirective: {
          directive: "doc" as DirectiveName,
          field: "category",
          fallback: "Common",
        },
        docOptions: {
          index: true,
        },
        printTypeOptions: {
          hierarchy: TypeHierarchy.ENTITY,
        },
      };

      const cliOpts: CliOptions = {
        base: "cli/schema",
        deprecated: "group",
        diff: "CLI" as TypeDiffMethod,
        groupByDirective: "@group(name|=misc)",
        homepage: "cli/my-homepage.md",
        index: true,
        link: "/cli",
        noSectionId: true,
        only: "@public",
        pretty: true,
        root: "cli",
        schema: "cli/my-schema.graphql",
        skip: "@noDoc",
        tmp: "./cli",
      };

      const config = await buildConfig(configFileOpts, cliOpts);

      expect(config).toStrictEqual({
        id: DEFAULT_OPTIONS.id,
        baseURL: cliOpts.base,
        // The legacy string form resolves to the object form naming the
        // implicitly loaded `@graphql-markdown/diff` module.
        diffMethod: { module: "@graphql-markdown/diff", method: "CLI" },
        force: DEFAULT_OPTIONS.force,
        groupByDirective: {
          directive: "group",
          fallback: "misc",
          field: "name",
        },
        homepageLocation: cliOpts.homepage,
        linkRoot: cliOpts.link,
        loaders: configFileOpts.loaders,
        formatter: undefined,
        metatags: DEFAULT_OPTIONS.metatags,
        outputAdapter: undefined,
        outputDir: join(cliOpts.root!, cliOpts.base!),
        prettify: cliOpts.pretty,
        schemaLocation: cliOpts.schema,
        telemetryContext: { option: undefined, trigger: undefined },
        isDefaultTmpDir: false,
        tmpDir: cliOpts.tmp,
        docOptions: {
          categorySort: DEFAULT_OPTIONS.docOptions!.categorySort,
          generatorFrameworkName: undefined,
          generatorFrameworkVersion: undefined,
          frontMatter: {},
          index: true,
          sectionHeaderId: false,
        },
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: "group",
          hierarchy: { entity: {} },
        },
        skipDocDirective: ["noDoc"],
        onlyDocDirective: ["public"],
        decorators: DEFAULT_OPTIONS.decorators,
      });
    });

    test("override default config using graphql-config", async () => {
      expect.hasAssertions();

      const configFileOpts = {
        baseURL: "docs/schema",
        schema: "assets/my-schema.graphql",
        rootPath: "output",
        linkRoot: "/docs",
        homepage: "assets/my-homepage.md",
        diffMethod: "NO-DIFF" as TypeDiffMethod,
        tmpDir: "./tmp",
        loaders: {
          ["UrlLoader" as ClassName]:
            "@graphql-tools/url-loader" as PackageName,
        },
        groupByDirective: {
          directive: "doc" as DirectiveName,
          field: "category",
          fallback: "Common",
        },
        docOptions: {
          frontMatter: { draft: true },
          index: true,
        },
        printTypeOptions: {
          exampleSection: { directive: "example" },
          hierarchy: TypeHierarchy.ENTITY,
        },
      };

      vi.spyOn(graphqlConfigModule, "loadConfiguration").mockResolvedValue(
        configFileOpts as unknown as Readonly<ExtensionProjectConfig>,
      );

      const config = await buildConfig(
        { docOptions: { frontMatter: { page_next: null } } },
        {},
      );

      expect(config).toStrictEqual({
        id: DEFAULT_OPTIONS.id,
        baseURL: configFileOpts.baseURL,
        // The legacy string form resolves to the object form naming the
        // implicitly loaded `@graphql-markdown/diff` module.
        diffMethod: {
          module: "@graphql-markdown/diff",
          method: "NO-DIFF",
        },
        force: DEFAULT_OPTIONS.force,
        groupByDirective: {
          directive: "doc",
          fallback: "Common",
          field: "category",
        },
        homepageLocation: configFileOpts.homepage,
        linkRoot: configFileOpts.linkRoot,
        loaders: configFileOpts.loaders,
        formatter: undefined,
        metatags: DEFAULT_OPTIONS.metatags,
        outputAdapter: undefined,
        outputDir: join(configFileOpts.rootPath!, configFileOpts.baseURL!),
        prettify: DEFAULT_OPTIONS.pretty,
        schemaLocation: configFileOpts.schema,
        telemetryContext: { option: undefined, trigger: undefined },
        isDefaultTmpDir: false,
        tmpDir: configFileOpts.tmpDir,
        docOptions: {
          categorySort: DEFAULT_OPTIONS.docOptions!.categorySort,
          generatorFrameworkName: undefined,
          generatorFrameworkVersion: undefined,
          frontMatter: { draft: true, page_next: null },
          index: true,
          sectionHeaderId: true,
        },
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          hierarchy: { entity: {} },
          exampleSection: { directive: "example" },
        },
        skipDocDirective: [],
        onlyDocDirective: [],
        decorators: DEFAULT_OPTIONS.decorators,
      });
    });

    test("schema option from CLI overrides that of config file", async () => {
      expect.hasAssertions();

      const configFileOpts: ConfigOptions = {
        baseURL: "base-from-config-file",
        schema: "schemaFromConfigFile.graphql",
        loaders: {},
      };
      const cliOpts: CliOptions = {
        pretty: true,
        schema: "schemaFromCLI.graphql",
      };

      const input = await buildConfig(configFileOpts, cliOpts);

      expect(input).toStrictEqual({
        baseURL: configFileOpts.baseURL,
        decorators: DEFAULT_OPTIONS.decorators,
        diffMethod: DEFAULT_OPTIONS.diffMethod,
        docOptions: {
          ...DEFAULT_OPTIONS.docOptions,
          generatorFrameworkName: undefined,
          generatorFrameworkVersion: undefined,
        },
        force: DEFAULT_OPTIONS.force,
        groupByDirective: undefined,
        homepageLocation: DEFAULT_OPTIONS.homepage,
        id: DEFAULT_OPTIONS.id,
        linkRoot: DEFAULT_OPTIONS.linkRoot,
        loaders: configFileOpts.loaders,
        formatter: undefined,
        metatags: DEFAULT_OPTIONS.metatags,
        onlyDocDirective: DEFAULT_OPTIONS.onlyDocDirective,
        outputAdapter: undefined,
        outputDir: join(DEFAULT_OPTIONS.rootPath!, configFileOpts.baseURL!),
        prettify: cliOpts.pretty,
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          hierarchy: DEFAULT_HIERARCHY,
        },
        schemaLocation: cliOpts.schema,
        skipDocDirective: DEFAULT_OPTIONS.skipDocDirective,
        telemetryContext: { option: undefined, trigger: undefined },
        isDefaultTmpDir: true,
        tmpDir: expect.stringContaining("graphql-markdown"),
      });
    });

    describe("default tmpDir", () => {
      test("is the same for the same outputDir from any cwd", async () => {
        expect.hasAssertions();

        const options = { rootPath: "/abs/docs", baseURL: "api" };
        const first = await buildConfig({ ...options, loaders: {} });
        vi.spyOn(process, "cwd").mockReturnValue("/elsewhere");
        const second = await buildConfig({ ...options, loaders: {} });

        expect(second.tmpDir).toBe(first.tmpDir);
        expect(first.isDefaultTmpDir).toBe(true);
      });

      test("differs for a different outputDir", async () => {
        expect.hasAssertions();

        const first = await buildConfig({ rootPath: "/abs/a", loaders: {} });
        const second = await buildConfig({ rootPath: "/abs/b", loaders: {} });

        expect(second.tmpDir).not.toBe(first.tmpDir);
      });

      test("is overridden by the config setting", async () => {
        expect.hasAssertions();

        const config = await buildConfig({ tmpDir: "/custom", loaders: {} });

        expect(config.tmpDir).toBe("/custom");
        expect(config.isDefaultTmpDir).toBe(false);
      });

      test("is overridden by the CLI flag", async () => {
        expect.hasAssertions();

        const config = await buildConfig(
          { tmpDir: "/custom", loaders: {} },
          { tmp: "/cli" },
        );

        expect(config.tmpDir).toBe("/cli");
        expect(config.isDefaultTmpDir).toBe(false);
      });
    });

    test("force flag from CLI switches diff method to FORCE", async () => {
      expect.hasAssertions();

      const cliOpts: CliOptions = { force: true };

      const input = await buildConfig({ loaders: {} }, cliOpts);

      expect(input).toStrictEqual({
        baseURL: DEFAULT_OPTIONS.baseURL,
        decorators: DEFAULT_OPTIONS.decorators,
        diffMethod: DiffMethod.FORCE as TypeDiffMethod,
        docOptions: {
          ...DEFAULT_OPTIONS.docOptions,
          generatorFrameworkName: undefined,
          generatorFrameworkVersion: undefined,
        },
        force: cliOpts.force,
        groupByDirective: DEFAULT_OPTIONS.groupByDirective,
        homepageLocation: DEFAULT_OPTIONS.homepage,
        id: DEFAULT_OPTIONS.id,
        linkRoot: DEFAULT_OPTIONS.linkRoot,
        loaders: {},
        formatter: undefined,
        metatags: DEFAULT_OPTIONS.metatags,
        onlyDocDirective: DEFAULT_OPTIONS.onlyDocDirective,
        outputAdapter: undefined,
        outputDir: join(DEFAULT_OPTIONS.rootPath!, DEFAULT_OPTIONS.baseURL!),
        prettify: DEFAULT_OPTIONS.pretty,
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          hierarchy: DEFAULT_HIERARCHY,
        },
        schemaLocation: DEFAULT_OPTIONS.schema,
        skipDocDirective: DEFAULT_OPTIONS.skipDocDirective,
        telemetryContext: { option: undefined, trigger: undefined },
        isDefaultTmpDir: true,
        tmpDir: expect.stringContaining("graphql-markdown"),
      });
    });

    test("force overrides diffMethod to FORCE", async () => {
      expect.hasAssertions();

      const configFileOpts: ConfigOptions = {
        diffMethod: DiffMethod.NONE,
        force: true,
        loaders: {},
      };

      const input = await buildConfig(configFileOpts);

      expect(input).toStrictEqual({
        baseURL: DEFAULT_OPTIONS.baseURL,
        decorators: DEFAULT_OPTIONS.decorators,
        diffMethod: DiffMethod.FORCE as TypeDiffMethod,
        docOptions: {
          ...DEFAULT_OPTIONS.docOptions,
          generatorFrameworkName: undefined,
          generatorFrameworkVersion: undefined,
        },
        force: configFileOpts.force,
        groupByDirective: DEFAULT_OPTIONS.groupByDirective,
        homepageLocation: DEFAULT_OPTIONS.homepage,
        id: DEFAULT_OPTIONS.id,
        linkRoot: DEFAULT_OPTIONS.linkRoot,
        loaders: {},
        formatter: undefined,
        metatags: DEFAULT_OPTIONS.metatags,
        onlyDocDirective: DEFAULT_OPTIONS.onlyDocDirective,
        outputAdapter: undefined,
        outputDir: join(DEFAULT_OPTIONS.rootPath!, DEFAULT_OPTIONS.baseURL!),
        prettify: DEFAULT_OPTIONS.pretty,
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          hierarchy: DEFAULT_HIERARCHY,
        },
        schemaLocation: DEFAULT_OPTIONS.schema,
        skipDocDirective: DEFAULT_OPTIONS.skipDocDirective,
        telemetryContext: { option: undefined, trigger: undefined },
        isDefaultTmpDir: true,
        tmpDir: expect.stringContaining("graphql-markdown"),
      });
    });

    test("correctly handles conditional expressions for homepage option", async () => {
      expect.hasAssertions();

      // Test with homepage defined
      const configWithHomepage = await buildConfig({
        homepage: "custom-homepage.md",
        loaders: {},
      });

      expect(configWithHomepage.homepageLocation).toBe("custom-homepage.md");

      // Test with homepage undefined (should use default)
      const configWithoutHomepage = await buildConfig({
        loaders: {},
      });

      expect(configWithoutHomepage.homepageLocation).toBe(
        ASSET_HOMEPAGE_LOCATION,
      );
    });

    test("correctly handles string literals in configuration", async () => {
      expect.hasAssertions();

      // Test with empty string values
      const config = await buildConfig({
        baseURL: "",
        schema: "",
        loaders: {},
      });

      expect(config.baseURL).toBe("");
      expect(config.schemaLocation).toBe("");

      // Test with non-empty values
      const configWithValues = await buildConfig({
        baseURL: "docs",
        schema: "schema.graphql",
        loaders: {},
      });

      expect(configWithValues.baseURL).toBe("docs");
      expect(configWithValues.schemaLocation).toBe("schema.graphql");
    });
  });

  describe("buildConfig() entry-point defaults", () => {
    const defaults = { formatter: "from-defaults", rootPath: "./defaults" };

    test("uses the defaults when nothing else sets the key", async () => {
      expect.assertions(2);

      const config = await buildConfig(undefined, undefined, undefined, {
        defaults,
      });

      expect(config.formatter).toBe("from-defaults");
      expect(config.outputDir).toContain("defaults");
    });

    test("deep-merges nested defaults with the built-in defaults", async () => {
      expect.assertions(2);

      const config = await buildConfig(undefined, undefined, undefined, {
        defaults: { printTypeOptions: { typeBadges: false } },
      });

      expect(config.printTypeOptions?.typeBadges).toBe(false);
      expect(config.printTypeOptions?.parentTypePrefix).toBe(
        DEFAULT_OPTIONS.printTypeOptions.parentTypePrefix,
      );
    });

    test("a config file option set to undefined keeps lower-precedence values", async () => {
      expect.assertions(2);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        formatter: "from-graphql-config",
      } as never);
      const config = await buildConfig(
        { formatter: undefined, rootPath: undefined } as ConfigOptions,
        undefined,
        undefined,
        { defaults },
      );

      expect(config.formatter).toBe("from-graphql-config");
      expect(config.outputDir).toContain("defaults");
    });

    test("defaults with an undefined formatter do not clear anything", async () => {
      expect.assertions(2);

      const config = await buildConfig(undefined, undefined, undefined, {
        defaults: { formatter: undefined, rootPath: "./defaults" },
      });

      expect(config.formatter).toBe(DEFAULT_OPTIONS.formatter);
      expect(config.outputDir).toContain("defaults");
    });

    test("GraphQL Config overrides the defaults", async () => {
      expect.assertions(2);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        formatter: "from-graphql-config",
        rootPath: "./graphql-config",
      } as never);
      const config = await buildConfig(undefined, undefined, undefined, {
        defaults,
      });

      expect(config.formatter).toBe("from-graphql-config");
      expect(config.outputDir).toContain("graphql-config");
    });

    test("an undefined outputAdapter keeps the GraphQL Config adapter", async () => {
      expect.assertions(1);

      const graphqlAdapter = { writeFile: vi.fn() };
      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        outputAdapter: graphqlAdapter,
      } as never);
      const config = await buildConfig(
        { outputAdapter: undefined } as ConfigOptions,
        undefined,
        undefined,
        { defaults },
      );

      expect(config.outputAdapter).toBe(graphqlAdapter);
    });

    test("a null outputAdapter disables the GraphQL Config adapter", async () => {
      expect.assertions(1);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        outputAdapter: { writeFile: vi.fn() },
      } as never);
      const config = await buildConfig(
        { outputAdapter: null } as unknown as ConfigOptions,
        undefined,
        undefined,
        { defaults },
      );

      expect(config.outputAdapter).toBeNull();
    });

    test("configuration file options override the defaults and GraphQL Config", async () => {
      expect.assertions(2);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        formatter: "from-graphql-config",
        rootPath: "./graphql-config",
      } as never);
      const config = await buildConfig(
        { formatter: "from-file", rootPath: "./file" } as ConfigOptions,
        undefined,
        undefined,
        { defaults },
      );

      expect(config.formatter).toBe("from-file");
      expect(config.outputDir).toContain("file");
    });

    test("CLI options override everything", async () => {
      expect.assertions(2);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        formatter: "from-graphql-config",
      } as never);
      const config = await buildConfig(
        { formatter: "from-file", rootPath: "./file" } as ConfigOptions,
        { formatter: "from-cli", root: "./cli" },
        undefined,
        { defaults },
      );

      expect(config.formatter).toBe("from-cli");
      expect(config.outputDir).toContain("cli");
    });
  });

  describe("buildConfig() M5: trusted vs untrusted module specifier validation", () => {
    test("allows an absolute formatter path from a JS config file", async () => {
      expect.assertions(1);

      const config = await buildConfig(
        { formatter: "/abs/path/to/formatter.mjs" } as ConfigOptions,
        undefined,
      );

      expect(config.formatter).toBe("/abs/path/to/formatter.mjs");
    });

    test("allows an absolute formatter path from a CLI flag", async () => {
      expect.assertions(1);

      const config = await buildConfig(undefined, {
        formatter: "/abs/path/to/formatter.mjs",
      } as CliOptions);

      expect(config.formatter).toBe("/abs/path/to/formatter.mjs");
    });

    test("rejects an absolute formatter path from graphql-config (untrusted data file)", async () => {
      expect.assertions(1);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        formatter: "/abs/path/to/formatter.mjs",
      } as never);

      await expect(buildConfig(undefined, undefined)).rejects.toThrow(
        "absolute paths are not allowed",
      );
    });

    describe("loaders trust per key", () => {
      const mockGraphql = (loaders: Record<string, string>) => {
        return vi
          .mocked(graphqlConfigModule.loadConfiguration)
          .mockResolvedValueOnce({
            loaders,
          } as never);
      };

      test("rejects an absolute path from an untrusted-only loader", async () => {
        expect.assertions(1);
        mockGraphql({ GraphQLFileLoader: "/abs/loader.mjs" });

        await expect(buildConfig(undefined, undefined)).rejects.toThrow(
          "absolute paths are not allowed",
        );
      });

      test("accepts an absolute path from a trusted loader", async () => {
        expect.assertions(1);

        await expect(
          buildConfig(
            { loaders: { GraphQLFileLoader: "/abs/loader.mjs" } } as never,
            undefined,
          ),
        ).resolves.toBeDefined();
      });

      test("validates each loader of a mixed config by its own source", async () => {
        expect.assertions(1);
        mockGraphql({ UrlLoader: "/abs/untrusted.mjs" });

        await expect(
          buildConfig(
            { loaders: { GraphQLFileLoader: "/abs/trusted.mjs" } } as never,
            undefined,
          ),
        ).rejects.toThrow("loaders.UrlLoader");
      });

      test("accepts a trusted object loader with its own module", async () => {
        expect.assertions(1);

        await expect(
          buildConfig(
            {
              loaders: { GraphQLFileLoader: { module: "/abs/trusted.mjs" } },
            } as never,
            undefined,
          ),
        ).resolves.toBeDefined();
      });

      test("rejects an untrusted module merged under a trusted object without module", async () => {
        expect.assertions(1);
        vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
          loaders: { GraphQLFileLoader: { module: "/abs/untrusted.mjs" } },
        } as never);

        await expect(
          buildConfig(
            {
              loaders: { GraphQLFileLoader: { options: { a: 1 } } },
            } as never,
            undefined,
          ),
        ).rejects.toThrow("absolute paths are not allowed");
      });

      test("accepts a trusted override of a same-key untrusted entry", async () => {
        expect.assertions(1);
        mockGraphql({ GraphQLFileLoader: "/abs/untrusted.mjs" });

        await expect(
          buildConfig(
            { loaders: { GraphQLFileLoader: "/abs/trusted.mjs" } } as never,
            undefined,
          ),
        ).resolves.toBeDefined();
      });
    });

    test("rejects a URL scheme formatter from a JS config file (trusted, scheme-only)", async () => {
      expect.assertions(1);

      await expect(
        buildConfig(
          {
            formatter: "data:text/javascript,export default {}",
          } as ConfigOptions,
          undefined,
        ),
      ).rejects.toThrow("URL scheme is not allowed");
    });

    test("rejects a URL scheme formatter from graphql-config (untrusted)", async () => {
      expect.assertions(1);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        formatter: "data:text/javascript,export default {}",
      } as never);

      await expect(buildConfig(undefined, undefined)).rejects.toThrow(
        "URL scheme is not allowed",
      );
    });

    test("allows an absolute diffMethod.module from a JS config file", async () => {
      expect.assertions(1);

      const config = await buildConfig(
        {
          diffMethod: {
            module: "/abs/path/to/diff.mjs",
            method: "SCHEMA-DIFF",
          },
        } as ConfigOptions,
        undefined,
      );

      expect(config.diffMethod).toStrictEqual({
        module: "/abs/path/to/diff.mjs",
        method: "SCHEMA-DIFF",
      });
    });

    test("rejects an absolute diffMethod.module from graphql-config (untrusted)", async () => {
      expect.assertions(1);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        diffMethod: {
          module: "/abs/path/to/diff.mjs",
          method: "SCHEMA-DIFF",
        },
      } as never);

      await expect(buildConfig(undefined, undefined)).rejects.toThrow(
        "absolute paths are not allowed",
      );
    });
  });

  describe("diffMethod module trust per source", () => {
    const abs = "/abs/path/to/diff.mjs";
    const mockData = (diffMethod: unknown): void => {
      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        diffMethod,
      } as never);
    };

    test("allows an absolute module from a trusted object with module", async () => {
      expect.assertions(1);
      mockData({ options: { a: 1 } });
      const config = await buildConfig(
        { diffMethod: { module: abs, method: "CLI" } } as ConfigOptions,
        undefined,
      );
      expect((config.diffMethod as { module: string }).module).toBe(abs);
    });

    test("rejects an untrusted absolute module under a trusted object without module", async () => {
      expect.assertions(1);
      mockData({ module: abs, method: "CLI" });
      await expect(
        buildConfig(
          { diffMethod: { options: { a: 1 } } } as unknown as ConfigOptions,
          undefined,
        ),
      ).rejects.toThrow("absolute paths are not allowed");
    });

    test("rejects an untrusted-only absolute module", async () => {
      expect.assertions(1);
      mockData({ module: abs, method: "CLI" });
      await expect(buildConfig(undefined, undefined)).rejects.toThrow(
        "absolute paths are not allowed",
      );
    });

    test("allows a trusted absolute module overriding an untrusted one", async () => {
      expect.assertions(1);
      mockData({ module: "some-pkg", method: "CLI" });
      const config = await buildConfig(
        { diffMethod: { module: abs, method: "CLI" } } as ConfigOptions,
        undefined,
      );
      expect((config.diffMethod as { module: string }).module).toBe(abs);
    });

    test("leaves the string form unaffected", async () => {
      expect.assertions(1);
      const config = await buildConfig(
        { diffMethod: "NO-DIFF" as TypeDiffMethod },
        undefined,
      );
      expect(config.diffMethod).toStrictEqual({
        module: "@graphql-markdown/diff",
        method: "NO-DIFF",
      });
    });
  });

  describe("buildConfig() changelogTrusted flag", () => {
    test("is true when the changelog option comes from a JS config file", async () => {
      expect.assertions(2);

      const config = await buildConfig(
        { changelog: { source: "snapshot" } } as ConfigOptions,
        undefined,
      );

      expect(config.changelog).toStrictEqual({ source: "snapshot" });
      expect(config.changelogTrusted).toBe(true);
    });

    test("is false when the changelog option comes from graphql-config (untrusted data file)", async () => {
      expect.assertions(1);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        changelog: { source: "snapshot", file: "../../outside" },
      } as never);

      const config = await buildConfig(undefined, undefined);

      expect(config.changelogTrusted).toBe(false);
    });

    test("is false when graphql-config supplies the file merged under a trusted object", async () => {
      expect.assertions(1);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        changelog: { file: "../../outside" },
      } as never);

      const config = await buildConfig(
        { changelog: { source: "snapshot" } } as ConfigOptions,
        undefined,
      );

      expect(config.changelogTrusted).toBe(false);
    });

    test("is true when the config file provides the same file as graphql-config", async () => {
      expect.assertions(1);

      vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValueOnce({
        changelog: { source: "snapshot" },
      } as never);

      const config = await buildConfig(
        { changelog: { source: "snapshot" } } as ConfigOptions,
        undefined,
      );

      expect(config.changelogTrusted).toBe(true);
    });

    test("is omitted when no changelog is configured", async () => {
      expect.assertions(2);

      const config = await buildConfig(undefined, undefined);

      expect(config.changelog).toBeUndefined();
      expect("changelogTrusted" in config).toBe(false);
    });
  });

  describe("groupByDirective in configuration", () => {
    const parsed = { directive: "doc", field: "category", fallback: "Common" };

    test("parses the string form from the config file", async () => {
      expect.assertions(1);

      const config = await buildConfig(
        { groupByDirective: "@doc(category|=Common)" },
        {},
      );

      expect(config.groupByDirective).toStrictEqual(parsed);
    });

    test("throws on an invalid string in the config file", async () => {
      expect.assertions(1);

      await expect(
        buildConfig({ groupByDirective: "@doc(category|=)" }, {}),
      ).rejects.toThrow('Invalid "@doc(category|=)"');
    });

    test("keeps the object form from the config file", async () => {
      expect.assertions(1);

      const config = await buildConfig({ groupByDirective: parsed }, {});

      expect(config.groupByDirective).toStrictEqual(parsed);
    });

    test("CLI overrides the config file", async () => {
      expect.assertions(1);

      const config = await buildConfig(
        { groupByDirective: "@doc(category|=Common)" },
        { groupByDirective: "@tag(name|=Other)" },
      );

      expect(config.groupByDirective).toStrictEqual({
        directive: "tag",
        field: "name",
        fallback: "Other",
      });
    });
  });

  describe("parseGroupByOption()", () => {
    test("returns object with groupBy config", () => {
      expect.assertions(3);

      const groupOptionsFlag = "@doc(category|=common)";
      const { directive, field, fallback } =
        parseGroupByOption(groupOptionsFlag)!;

      expect(directive).toBe("doc");
      expect(field).toBe("category");
      expect(fallback).toBe("common");
    });

    test("returns object with default fallback if not set", () => {
      expect.assertions(3);

      const groupOptionsFlag = "@doc(category)";
      const { directive, field, fallback } =
        parseGroupByOption(groupOptionsFlag)!;

      expect(directive).toBe("doc");
      expect(field).toBe("category");
      expect(fallback).toBe("Miscellaneous");
    });

    test("throws an error if string format is invalid", () => {
      expect.assertions(1);

      const groupOptionsFlag = "@doc(category|=)";

      expect(() => {
        parseGroupByOption(groupOptionsFlag);
      }).toThrow(`Invalid "${groupOptionsFlag}"`);
    });

    test.each([
      [undefined],
      [null],
      [1],
      [["foobar"]],
      [{ groupOptions: "foobar" }],
    ])("returns undefined if groupOptions is not a string", (groupOptions) => {
      expect.hasAssertions();

      expect(parseGroupByOption(groupOptions)).toBeUndefined();
    });

    // Test for Regex mutation (line 682)
    test("handles complex directive patterns correctly", () => {
      expect.hasAssertions();

      // Test normal case
      expect(parseGroupByOption("@doc(field|=fallback)")).toStrictEqual({
        directive: "doc",
        field: "field",
        fallback: "fallback",
      });

      // Test non-standard but valid format cases
      expect(
        parseGroupByOption("@directive123(field_name|=fallback_value)"),
      ).toStrictEqual({
        directive: "directive123",
        field: "field_name",
        fallback: "fallback_value",
      });

      // Should reject malformed directives
      expect(() => {
        return parseGroupByOption("@(field|=fallback)");
      }).toThrow();
      expect(() => {
        return parseGroupByOption("@doc(|=fallback)");
      }).toThrow();
    });

    test.each([[null], [undefined], [42], [{}]])(
      "returns undefined if %s not a string",
      (value: unknown) => {
        expect.hasAssertions();

        expect(parseGroupByOption(value)).toBeUndefined();
      },
    );
  });

  describe("getDecoratorsOption", () => {
    const decorator = {
      render: (): string => {
        return "content";
      },
    };

    test.each([undefined, null])(
      "returns undefined if not configured (%s)",
      (value) => {
        expect.assertions(1);

        expect(getDecoratorsOption(value)).toBeUndefined();
      },
    );

    test.each([false, 0, ""])(
      "throws a type error if the option is the falsy non-object %p",
      (value) => {
        expect.assertions(1);

        expect(() => {
          getDecoratorsOption(value as unknown as Decorators);
        }).toThrow(
          new TypeError("Option 'decorators' must be a map of decorator ids."),
        );
      },
    );

    test("returns the decorators if valid, with an id that differs from any directive name", () => {
      expect.assertions(1);

      expect(
        getDecoratorsOption({ responses: decorator } as Decorators),
      ).toStrictEqual({ responses: decorator });
    });

    test("returns the decorators when predicate and resolve are both set", () => {
      expect.assertions(1);

      const full = {
        ...decorator,
        predicate: (): boolean => {
          return true;
        },
        resolve: (): Record<string, unknown>[] => {
          return [];
        },
      };

      expect(
        getDecoratorsOption({ responses: full } as Decorators),
      ).toStrictEqual({ responses: full });
    });

    test("throws a type error if the option is a list", () => {
      expect.assertions(1);

      expect(() => {
        getDecoratorsOption([decorator] as unknown as Decorators);
      }).toThrow(
        new TypeError("Option 'decorators' must be a map of decorator ids."),
      );
    });

    test("throws a type error if a decorator has no id", () => {
      expect.assertions(1);

      expect(() => {
        getDecoratorsOption({ "": decorator } as Decorators);
      }).toThrow(
        new TypeError(
          "Option 'decorators' requires a non-empty id for each decorator.",
        ),
      );
    });

    test("throws an error if a decorator id is reserved", () => {
      expect.assertions(1);

      expect(() => {
        getDecoratorsOption({ metadata: decorator } as Decorators);
      }).toThrow("Decorator id 'metadata' is reserved, please use another id.");
    });

    test("throws an error if a decorator claims the page title section id", () => {
      expect.assertions(1);

      expect(() => {
        getDecoratorsOption({ title: decorator } as Decorators);
      }).toThrow("Decorator id 'title' is reserved, please use another id.");
    });

    test("ignores a decorator named '__proto__', which is not an own property", () => {
      expect.assertions(1);

      expect(
        getDecoratorsOption({ __proto__: decorator } as Decorators),
      ).toStrictEqual({});
    });

    test("throws a type error if a decorator has no render function", () => {
      expect.assertions(1);

      expect(() => {
        getDecoratorsOption({
          responses: { render: {} },
        } as unknown as Decorators);
      }).toThrow(
        new TypeError("Decorator 'responses' requires a 'render' function."),
      );
    });

    test.each([null, undefined])(
      "throws the same friendly error, not a raw TypeError, when a decorator entry is %s",
      (value) => {
        expect.assertions(1);

        expect(() => {
          getDecoratorsOption({ responses: value } as unknown as Decorators);
        }).toThrow(
          new TypeError("Decorator 'responses' requires a 'render' function."),
        );
      },
    );

    test("throws a type error if predicate is not a function", () => {
      expect.assertions(1);

      expect(() => {
        getDecoratorsOption({
          responses: { ...decorator, predicate: "nope" },
        } as unknown as Decorators);
      }).toThrow(
        new TypeError(
          "Decorator 'responses' option 'predicate' must be a function.",
        ),
      );
    });

    test("throws a type error if resolve is not a function", () => {
      expect.assertions(1);

      expect(() => {
        getDecoratorsOption({
          responses: { ...decorator, resolve: "nope" },
        } as unknown as Decorators);
      }).toThrow(
        new TypeError(
          "Decorator 'responses' option 'resolve' must be a function.",
        ),
      );
    });

    test.each([
      { into: "tags" },
      { after: "metadata" },
      { before: "metadata" },
    ])("returns the decorators when position is %p", (position) => {
      expect.assertions(1);

      const withPosition = { ...decorator, position };

      expect(
        getDecoratorsOption({ responses: withPosition } as Decorators),
      ).toStrictEqual({ responses: withPosition });
    });

    test.each([
      {},
      { after: "metadata", into: "tags" },
      { after: "" },
      { into: 123 },
    ])(
      "throws a type error if position does not set exactly one of after/before/into to a non-empty string (%p)",
      (position) => {
        expect.assertions(1);

        expect(() => {
          getDecoratorsOption({
            responses: { ...decorator, position },
          } as unknown as Decorators);
        }).toThrow(
          new TypeError(
            "Decorator 'responses' option 'position' must set exactly one of 'after', 'before', or 'into' to a non-empty string.",
          ),
        );
      },
    );
  });

  describe("getDocOptions()", () => {
    test("returns object with default index and default frontMatter", () => {
      expect.assertions(2);

      const { index, frontMatter } = getDocOptions();

      expect(index).toBeFalsy();
      expect(frontMatter).toStrictEqual({});
    });

    test("returns object with parsed index from cli", () => {
      expect.assertions(2);

      const { index, frontMatter } = getDocOptions({ index: true });

      expect(index).toBeTruthy();
      expect(frontMatter).toStrictEqual({});
    });

    test("returns object with parsed index from config", () => {
      expect.assertions(2);

      const { index, frontMatter } = getDocOptions(undefined, {
        index: true,
        frontMatter: undefined,
      });

      expect(index).toBeTruthy();
      expect(frontMatter).toStrictEqual({});
    });

    test("returns object with parsed frontMatter from config", () => {
      expect.assertions(2);

      const { index, frontMatter } = getDocOptions(undefined, {
        frontMatter: { draft: true },
      });

      expect(index).toBeFalsy();
      expect(frontMatter).toStrictEqual({ draft: true });
    });

    test("returns object with the generator framework from config", () => {
      expect.assertions(2);

      const { generatorFrameworkName, generatorFrameworkVersion } =
        getDocOptions(undefined, {
          generatorFrameworkName: "docusaurus",
          generatorFrameworkVersion: "3.10.2",
        });

      expect(generatorFrameworkName).toBe("docusaurus");
      expect(generatorFrameworkVersion).toBe("3.10.2");
    });
  });

  describe("parseDeprecatedPrintTypeOptions", () => {
    test("returns empty object", () => {
      expect.hasAssertions();
      expect(parseDeprecatedPrintTypeOptions({}, undefined)).toStrictEqual({});
    });
  });

  describe("parseDeprecatedDocOptions", () => {
    test("returns empty object", () => {
      expect.hasAssertions();
      expect(parseDeprecatedDocOptions({}, undefined)).toStrictEqual({});
    });
  });

  describe("getTypeHierarchyOption()", () => {
    test("returns default if not set", () => {
      expect.assertions(1);

      const hierarchy = getTypeHierarchyOption();

      expect(hierarchy).toStrictEqual(DEFAULT_HIERARCHY);
    });

    test("throws an error if cli and config are different", () => {
      expect.assertions(1);

      expect(() => {
        return getTypeHierarchyOption(TypeHierarchy.ENTITY, TypeHierarchy.FLAT);
      }).toThrow(
        `Hierarchy option mismatch in CLI flag '${TypeHierarchy.ENTITY}' and config '${TypeHierarchy.FLAT}'`,
      );
    });

    test("returns advanced config if set", () => {
      expect.assertions(1);

      const option = {
        [TypeHierarchy.API]: { operations: "api" },
      };
      const hierarchy = getTypeHierarchyOption(undefined, option);

      expect(hierarchy).toStrictEqual(option);
    });

    test.each([
      { config: TypeHierarchy.ENTITY, cli: undefined },
      { config: TypeHierarchy.API, cli: undefined },
      { config: TypeHierarchy.FLAT, cli: undefined },
    ])(
      "returns config hierarchy if set",
      ({
        config,
        cli,
      }: {
        config: Maybe<TypeHierarchyType>;
        cli: Maybe<TypeHierarchyValueType>;
      }) => {
        expect.assertions(1);

        const hierarchy = getTypeHierarchyOption(cli, config);

        expect(hierarchy).toStrictEqual({ [config as string]: {} });
      },
    );

    test.each([
      { cli: TypeHierarchy.ENTITY, config: undefined },
      { cli: TypeHierarchy.API, config: undefined },
      { cli: TypeHierarchy.FLAT, config: undefined },
    ])(
      "returns cli hierarchy if set",
      ({
        config,
        cli,
      }: {
        config: Maybe<TypeHierarchyType>;
        cli: Maybe<TypeHierarchyValueType>;
      }) => {
        expect.assertions(1);

        const hierarchy = getTypeHierarchyOption(cli, config);

        expect(hierarchy).toStrictEqual({ [cli as string]: {} });
      },
    );

    test("handles string literals in hierarchy configuration", () => {
      expect.assertions(3);

      // Test with empty string (should use default)
      const emptyHierarchy = getTypeHierarchyOption(
        "" as TypeHierarchyValueType,
      );
      expect(emptyHierarchy).toStrictEqual(DEFAULT_HIERARCHY);

      // Test with specific hierarchy type
      const apiHierarchy = getTypeHierarchyOption(TypeHierarchy.API);
      expect(apiHierarchy).toStrictEqual({ [TypeHierarchy.API]: {} });

      // Test with different type
      const flatHierarchy = getTypeHierarchyOption(TypeHierarchy.FLAT);
      expect(flatHierarchy).toStrictEqual({ [TypeHierarchy.FLAT]: {} });
    });

    test("handles conditional expressions in config detection", () => {
      expect.assertions(2);

      // Test with truthy conditional
      const configHierarchy = {
        [TypeHierarchy.API]: {
          operations: "Operations",
          types: "Types",
        },
      };

      const result1 = getTypeHierarchyOption(undefined, configHierarchy);
      expect(result1).toStrictEqual(configHierarchy);

      // Test with both CLI and config set to same value (should not throw)
      const result2 = getTypeHierarchyOption(
        TypeHierarchy.API,
        TypeHierarchy.API,
      );
      expect(result2).toStrictEqual({ [TypeHierarchy.API]: {} });
    });

    test.each([
      [undefined, undefined],
      [null, undefined],
    ])("handles type hierarchy edge cases", (cliOption, configOption) => {
      expect.hasAssertions();

      // Test with undefined/null values
      expect(getTypeHierarchyOption(cliOption, configOption)).toStrictEqual(
        DEFAULT_HIERARCHY,
      );
    });
  });

  describe("parseHomepageOption", () => {
    test("returns default homepage no option passed", () => {
      expect.hasAssertions();

      expect(parseHomepageOption(undefined, undefined)).toStrictEqual(
        DEFAULT_OPTIONS.homepage,
      );
    });

    test("returns cli homepage if set", () => {
      expect.hasAssertions();

      expect(parseHomepageOption("homepage.md", undefined)).toBe("homepage.md");
    });

    test("returns config homepage if set", () => {
      expect.hasAssertions();

      expect(parseHomepageOption(undefined, "config.md")).toBe("config.md");
    });

    test("returns undefined if config homepage is false", () => {
      expect.hasAssertions();

      expect(parseHomepageOption(undefined, false)).toBeUndefined();
    });

    test("returns cli homepage override config homepage", () => {
      expect.hasAssertions();

      expect(parseHomepageOption("homepage.md", "config.md")).toBe(
        "homepage.md",
      );
    });
  });

  describe("mutation test: edge cases and boundary conditions", () => {
    test("getTypeHierarchyOption handles case-insensitive hierarchy values", () => {
      expect.assertions(3);

      // Test case variations
      const lowercase = getTypeHierarchyOption(
        "entity" as TypeHierarchyValueType,
      );
      const uppercase = getTypeHierarchyOption(
        "ENTITY" as TypeHierarchyValueType,
      );
      const mixedcase = getTypeHierarchyOption(
        "EnTiTy" as TypeHierarchyValueType,
      );

      expect(lowercase).toStrictEqual({ [TypeHierarchy.ENTITY]: {} });
      expect(uppercase).toStrictEqual({ [TypeHierarchy.ENTITY]: {} });
      expect(mixedcase).toStrictEqual({ [TypeHierarchy.ENTITY]: {} });
    });
  });
});

describe("invalid hierarchy and deprecated values", () => {
  test.each([
    { cli: "foo", config: undefined, source: "CLI" },
    { cli: undefined, config: "foo", source: "config" },
  ])(
    "getTypeHierarchyOption throws for an unknown $source value",
    ({ cli, config }) => {
      expect.assertions(1);

      expect(() => {
        return getTypeHierarchyOption(
          cli as TypeHierarchyValueType,
          config as TypeHierarchyType,
        );
      }).toThrow(
        'Invalid "hierarchy" value "foo": expected api, entity or flat.',
      );
    },
  );

  test.each([
    { cli: "API", config: undefined, expected: TypeHierarchy.API },
    { cli: undefined, config: "Entity", expected: TypeHierarchy.ENTITY },
  ])(
    "getTypeHierarchyOption accepts mixed case values",
    ({ cli, config, expected }) => {
      expect.assertions(1);

      expect(
        getTypeHierarchyOption(
          cli as TypeHierarchyValueType,
          config as TypeHierarchyType,
        ),
      ).toStrictEqual({ [expected]: {} });
    },
  );

  test.each([
    { cli: { deprecated: "foo" }, config: undefined, source: "CLI" },
    {
      cli: undefined,
      config: { printTypeOptions: { deprecated: "foo" } },
      source: "config",
    },
  ])(
    "buildConfig throws for an unknown deprecated $source value",
    async ({ cli, config }) => {
      expect.assertions(1);

      await expect(
        buildConfig(
          config as unknown as ConfigOptions,
          cli as unknown as CliOptions,
        ),
      ).rejects.toThrow(
        'Invalid "deprecated" value "foo": expected default, group or skip.',
      );
    },
  );

  test("buildConfig accepts a mixed case deprecated value", async () => {
    expect.assertions(1);

    const config = await buildConfig(undefined, {
      deprecated: "Group",
    } as unknown as CliOptions);

    expect(config.printTypeOptions.deprecated).toBe("group");
  });

  test("buildConfig uses the default for an empty deprecated value", async () => {
    expect.assertions(1);

    const config = await buildConfig(undefined, {
      deprecated: "",
    } as unknown as CliOptions);

    expect(config.printTypeOptions.deprecated).toBe(
      DEFAULT_OPTIONS.printTypeOptions.deprecated,
    );
  });
});

describe("mutation test: ensure all hierarchy types are tested", () => {
  test.each([TypeHierarchy.ENTITY, TypeHierarchy.FLAT, TypeHierarchy.API])(
    "getTypeHierarchyOption recognizes %s hierarchy type",
    (hierarchyType) => {
      expect.assertions(1);

      const result = getTypeHierarchyOption(
        hierarchyType as TypeHierarchyValueType,
      );

      expect(result).toStrictEqual({ [hierarchyType]: {} });
    },
  );

  test("getTypeHierarchyOption with case-insensitive flat hierarchy", () => {
    expect.assertions(3);

    const lowerFlat = getTypeHierarchyOption("flat" as TypeHierarchyValueType);
    const upperFlat = getTypeHierarchyOption("FLAT" as TypeHierarchyValueType);
    const mixedFlat = getTypeHierarchyOption("FlaT" as TypeHierarchyValueType);

    expect(lowerFlat).toStrictEqual({ [TypeHierarchy.FLAT]: {} });
    expect(upperFlat).toStrictEqual({ [TypeHierarchy.FLAT]: {} });
    expect(mixedFlat).toStrictEqual({ [TypeHierarchy.FLAT]: {} });
  });

  test("getTypeHierarchyOption with case-insensitive api hierarchy", () => {
    expect.assertions(3);

    const lowerApi = getTypeHierarchyOption("api" as TypeHierarchyValueType);
    const upperApi = getTypeHierarchyOption("API" as TypeHierarchyValueType);
    const mixedApi = getTypeHierarchyOption("Api" as TypeHierarchyValueType);

    expect(lowerApi).toStrictEqual({ [TypeHierarchy.API]: {} });
    expect(upperApi).toStrictEqual({ [TypeHierarchy.API]: {} });
    expect(mixedApi).toStrictEqual({ [TypeHierarchy.API]: {} });
  });

  test("getTypeHierarchyOption with numeric config returns it as-is", () => {
    expect.assertions(1);

    const config = 123 as any;
    const result = getTypeHierarchyOption(undefined, config);

    expect(result).toStrictEqual(123);
  });

  test("getTypeHierarchyOption with object config returns it as-is", () => {
    expect.assertions(1);

    const config = { [TypeHierarchy.API]: { operations: "Operations" } };
    const result = getTypeHierarchyOption(undefined, config);

    expect(result).toStrictEqual(config);
  });
});

describe("getDiffMethod", () => {
  test("returns DiffMethod.FORCE when using getForcedDiffMethod", () => {
    expect.assertions(1);

    const result = getForcedDiffMethod();

    expect(result).toBe(DiffMethod.FORCE);
  });

  test("returns provided method via getDiffMethod", () => {
    expect.assertions(1);

    const result = getDiffMethod(DiffMethod.NONE);

    expect(result).toBe(DiffMethod.NONE);
  });

  test("normalizes diff method to uppercase", () => {
    expect.assertions(1);

    const result = getDiffMethod(DiffMethod.FORCE);

    expect(result).toBe(DiffMethod.FORCE);
  });

  test("maps a legacy string method to the implicit diff module", () => {
    expect.assertions(1);

    const result = getDiffMethod("SCHEMA-DIFF" as TypeDiffMethod);

    expect(result).toStrictEqual({
      module: "@graphql-markdown/diff",
      method: "SCHEMA-DIFF",
    });
  });

  test("normalizes a legacy string method to uppercase", () => {
    expect.assertions(1);

    const result = getDiffMethod("schema-diff" as TypeDiffMethod);

    expect(result).toStrictEqual({
      module: "@graphql-markdown/diff",
      method: "SCHEMA-DIFF",
    });
  });

  test.each([["SCHEMA-DIFF"], ["SCHEMA-HASH"]])(
    "logs a deprecation warning for the legacy string method %s",
    (method) => {
      expect.assertions(1);

      vi.mocked(log).mockClear();

      getDiffMethod(method as TypeDiffMethod);

      expect(log).toHaveBeenCalledWith(
        expect.stringContaining(
          `The string diffMethod "${method}" implicitly loads the @graphql-markdown/diff module. This is deprecated`,
        ),
        "warn",
      );
    },
  );

  test("does not log a deprecation warning for NONE or FORCE", () => {
    expect.assertions(1);

    vi.mocked(log).mockClear();

    getDiffMethod(DiffMethod.NONE);
    getDiffMethod(DiffMethod.FORCE);

    expect(log).not.toHaveBeenCalled();
  });

  test("passes the object form through, validated", () => {
    expect.assertions(1);

    const config: DiffMethodConfig = {
      module: "@graphql-markdown/diff",
      method: "SCHEMA-DIFF",
      options: { foo: "bar" },
    };

    expect(getDiffMethod(config)).toStrictEqual(config);
  });

  // M1: object-form method is passed through as-is, not uppercased.
  test("preserves the case of a custom object-form method", () => {
    expect.assertions(1);

    const config: DiffMethodConfig = {
      module: "@graphql-markdown/diff",
      method: "my-Custom-Method",
    };

    expect(getDiffMethod(config)).toStrictEqual({
      module: "@graphql-markdown/diff",
      method: "my-Custom-Method",
    });
  });

  test("still rejects NONE and FORCE case-insensitively in the object form", () => {
    expect.assertions(2);

    expect(() => {
      return getDiffMethod({
        module: "@graphql-markdown/diff",
        method: "none",
      });
    }).toThrow('Diff method "NONE" cannot be used in the object form');
    expect(() => {
      return getDiffMethod({
        module: "@graphql-markdown/diff",
        method: "force",
      });
    }).toThrow('Diff method "FORCE" cannot be used in the object form');
  });

  test("throws a TypeError on values that are neither a string nor an object", () => {
    expect.assertions(2);

    expect(() => {
      return getDiffMethod(null as unknown as DiffMethodConfig);
    }).toThrow(TypeError);
    expect(() => {
      return getDiffMethod(42 as unknown as DiffMethodConfig);
    }).toThrow(TypeError);
  });

  test("throws when the object form misses module or method", () => {
    expect.assertions(2);

    expect(() => {
      return getDiffMethod({ method: "SCHEMA-DIFF" } as DiffMethodConfig);
    }).toThrow("Option 'diffMethod' requires a non-empty 'module' string.");
    expect(() => {
      return getDiffMethod({
        module: "@graphql-markdown/diff",
      } as DiffMethodConfig);
    }).toThrow("Option 'diffMethod' requires a non-empty 'method' string.");
  });

  test.each([["NONE"], ["FORCE"]])(
    "rejects %s in the object form of diffMethod",
    (method) => {
      expect.assertions(1);

      expect(() => {
        return getDiffMethod({
          module: "@graphql-markdown/diff",
          method,
        });
      }).toThrow(
        `Diff method "${method}" cannot be used in the object form of 'diffMethod'`,
      );
    },
  );
});

describe("getVisibilityDirectives additional validation", () => {
  test("validates correct error message when directive appears in both lists", () => {
    expect.assertions(1);

    expect(() => {
      getVisibilityDirectives(
        { only: ["@public" as DirectiveName] },
        { skipDocDirective: ["@public" as DirectiveName] },
      );
    }).toThrow(
      "The same directive cannot be declared in 'onlyDocDirective' and 'skipDocDirective'.",
    );
  });

  test("detects conflict with multiple directives in only list", () => {
    expect.assertions(1);

    expect(() => {
      getVisibilityDirectives(
        { only: ["@admin" as DirectiveName, "@public" as DirectiveName] },
        { skipDocDirective: ["@admin" as DirectiveName] },
      );
    }).toThrow(
      "The same directive cannot be declared in 'onlyDocDirective' and 'skipDocDirective'.",
    );
  });
});

describe("validateModuleSpecifier (untrusted boundary)", () => {
  test.each([
    "../x.mjs",
    "./a/../../x.mjs",
    ".\\a\\..\\..\\x.mjs",
    "foo/../../evil.mjs",
    "%2e%2e/x",
    "./%2E%2E/x",
    "a\\b",
    "..",
    "@scope/../x",
    ".\\x.mjs",
    ".\\sub\\x.mjs",
    "..\\x.mjs",
    "./a\\b.mjs",
  ])("rejects %s", (specifier) => {
    expect.assertions(1);

    expect(() => {
      return validateModuleSpecifier(specifier, "formatter");
    }).toThrow("Invalid module specifier");
  });

  test.each([
    "@graphql-markdown/diff",
    "@graphql-markdown/diff-inspector",
    "some-package",
    "some-package/dist/mod.mjs",
    "./local-module.mjs",
    "./nested/mod.mjs",
    "./x.mjs",
    "./sub/x.mjs",
  ])("accepts %s", (specifier) => {
    expect.assertions(1);

    expect(() => {
      return validateModuleSpecifier(specifier, "formatter");
    }).not.toThrow();
  });

  test("trusted sources still accept a parent-relative path", () => {
    expect.assertions(1);

    expect(() => {
      return validateModuleSpecifierScheme("../x.mjs", "formatter");
    }).not.toThrow();
  });
});

describe("getChangelogOption()", () => {
  test("returns undefined when the option is absent", () => {
    expect(getChangelogOption(undefined)).toBeUndefined();
    expect(getChangelogOption(null as never)).toBeUndefined();
  });

  test("leaves labels unset for the snapshot source unless given", () => {
    expect(getChangelogOption({ source: "snapshot" })).toStrictEqual({
      source: "snapshot",
    });
    expect(
      getChangelogOption({ source: "snapshot", labels: "tags" }),
    ).toStrictEqual({ source: "snapshot", labels: "tags" });
  });

  test("applies the git/tags defaults", () => {
    expect(getChangelogOption({})).toStrictEqual({
      source: "git",
      labels: "tags",
    });
  });

  test("keeps valid since, file and diff values", () => {
    expect(
      getChangelogOption(
        {
          source: "snapshot",
          labels: "dates",
          since: "v1.0.0",
          file: ".changelog",
          diff: { module: "@acme/diff", method: "diff" },
        },
        true,
      ),
    ).toStrictEqual({
      source: "snapshot",
      labels: "dates",
      since: "v1.0.0",
      file: ".changelog",
      diff: { module: "@acme/diff", method: "diff" },
    });
  });

  test.each([[false], [""], ["git"], [[]]])(
    "rejects the non-object option %j",
    (value) => {
      expect(() => {
        return getChangelogOption(value as never);
      }).toThrow("Option 'changelog' must be an object.");
    },
  );

  test("throws for an unknown key and names the supported ones", () => {
    expect(() => {
      return getChangelogOption({ sorce: "git" } as never);
    }).toThrow(/"changelog"[\s\S]*"source"/);
  });

  test.each([
    [{ source: "svn" }, "changelog.source"],
    [{ labels: "hash" }, "changelog.labels"],
    [{ source: null }, "changelog.source"],
    [{ labels: null }, "changelog.labels"],
    [{ since: "" }, "changelog.since"],
    [{ file: 3 }, "changelog.file"],
    [{ diff: "NONE" }, "changelog.diff"],
    [{ diff: [] }, "changelog.diff"],
  ])("throws for the invalid value %j", (value, name) => {
    expect(() => {
      return getChangelogOption(value as never);
    }).toThrow(name);
  });
});
