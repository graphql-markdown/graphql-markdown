import type { Mock } from "vitest";

import { vol } from "memfs";

import { join } from "node:path";

import * as CoreGraphQLConfig from "../../../src/config/graphql-config";
import {
  buildConfig,
  DEFAULT_HIERARCHY,
  DEFAULT_OPTIONS,
} from "../../../src/config";

vi.mock("graphql-config");
import * as GraphQLConfig from "graphql-config";

const mockLoadConfig = (
  schema: string,
  extensions: { "graphql-markdown"?: Record<string, unknown> },
) => {
  return vi.spyOn(GraphQLConfig, "loadConfig").mockResolvedValueOnce({
    getProject: () => {
      return {
        extension: (): any => {
          return {
            documents: undefined,
            exclude: undefined,
            include: undefined,
            schema,
            ...extensions["graphql-markdown"],
          } as unknown as any;
        },
      } as unknown as any;
    },
  } as unknown as any);
};

const mockLoadConfigWithPath = (schema: unknown, filepath: string) => {
  return vi.spyOn(GraphQLConfig, "loadConfig").mockResolvedValueOnce({
    filepath,
    getProject: () => {
      return {
        extension: (): any => {
          return { schema };
        },
      } as unknown as any;
    },
  } as unknown as any);
};

describe("graphql-config", () => {
  describe("config filepath and schema pointers", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    test("exposes the resolved config file path without leaking it into the config", async () => {
      expect.hasAssertions();

      mockLoadConfigWithPath("schema.graphql", "/repo/.graphqlrc.yml");

      const result = await CoreGraphQLConfig.loadConfiguration("default");

      expect(result).toStrictEqual({ schema: "schema.graphql" });
      expect(CoreGraphQLConfig.getConfigFilepath(result)).toBe(
        "/repo/.graphqlrc.yml",
      );
      expect(CoreGraphQLConfig.getConfigFilepath(undefined)).toBeUndefined();
    });

    test("warns when extra schema pointers are ignored", async () => {
      expect.hasAssertions();

      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockLoadConfigWithPath(
        [{ "http://a/graphql": { headers: {} } }, "b.graphql", "c.graphql"],
        "/repo/.graphqlrc.yml",
      );

      const result = await CoreGraphQLConfig.loadConfiguration("default");

      expect(result?.schema).toBe("http://a/graphql");
      expect(warn.mock.calls.flat().join(" ")).toContain(
        "Only the first schema pointer is used; 2 more were ignored.",
      );
    });
  });

  describe("loadConfiguration()", () => {
    afterEach(() => {
      vol.reset();
      vi.restoreAllMocks();
      vi.resetAllMocks();
    });

    test("returns undefined if graphql-config empty", async () => {
      expect.hasAssertions();

      await expect(
        CoreGraphQLConfig.loadConfiguration("default"),
      ).resolves.toBeUndefined();
    });

    test("returns undefined if an error is thrown", async () => {
      expect.hasAssertions();

      vi.spyOn(CoreGraphQLConfig, "setLoaderOptions").mockImplementationOnce(
        () => {
          throw new Error();
        },
      );

      await expect(
        CoreGraphQLConfig.loadConfiguration("default", undefined, {
          throwOnMissing: true,
          throwOnEmpty: true,
        }),
      ).resolves.toBeUndefined();
    });

    test.each([
      ["http://localhost:4000/graphql"],
      [
        [
          {
            "http://localhost:4000/graphql": {
              headers: { Authorization: true },
            },
          },
        ],
      ],
    ])("returns config if graphql-config valid - %#", async (schema) => {
      expect.hasAssertions();

      const graphqlConfig = {
        schema,
        extensions: {
          "graphql-markdown": {
            baseURL: "test",
          },
        },
      };

      const spy = mockLoadConfig(
        graphqlConfig.schema,
        graphqlConfig.extensions,
      );

      await expect(
        CoreGraphQLConfig.loadConfiguration("default", undefined, {
          throwOnMissing: true,
          throwOnEmpty: true,
        }),
      ).resolves.toStrictEqual({
        baseURL: "test",
        documents: undefined,
        exclude: undefined,
        include: undefined,
        schema: "http://localhost:4000/graphql",
      });
      expect(spy).toHaveBeenCalledWith({
        extensions: [CoreGraphQLConfig.graphQLConfigExtension],
        throwOnMissing: true,
        throwOnEmpty: true,
      });
    });

    test.each([
      [
        ["./schema/*.graphql", "./extra.graphql"],
        ["./schema/*.graphql", "./extra.graphql"],
      ],
      [["./only.graphql"], "./only.graphql"],
    ])("handles string array schema - %#", async (schema, expected) => {
      expect.hasAssertions();

      mockLoadConfig(schema, {
        "graphql-markdown": { baseURL: "test" },
      });

      await expect(
        CoreGraphQLConfig.loadConfiguration("default", undefined, {
          throwOnMissing: true,
          throwOnEmpty: true,
        }),
      ).resolves.toStrictEqual({
        baseURL: "test",
        documents: undefined,
        exclude: undefined,
        include: undefined,
        schema: expected,
      });
    });

    test("returns default config", async () => {
      expect.hasAssertions();

      const graphqlConfig = {
        schema: [
          {
            "http://localhost:4000/graphql": {
              headers: { Authorization: true },
            },
          },
        ],
        extensions: {
          "graphql-markdown": {
            baseURL: "default",
            loaders: {
              UrlLoader: {
                module: "@graphql-tools/url-loader",
                options: {
                  method: "POST",
                },
              },
            },
          },
        },
      };

      mockLoadConfig(graphqlConfig.schema, graphqlConfig.extensions);

      await expect(
        CoreGraphQLConfig.loadConfiguration("default", undefined, {
          throwOnMissing: true,
          throwOnEmpty: true,
        }),
      ).resolves.toStrictEqual({
        baseURL: "default",
        documents: undefined,
        exclude: undefined,
        include: undefined,
        loaders: {
          UrlLoader: {
            module: "@graphql-tools/url-loader",
            options: {
              method: "POST",
              headers: {
                Authorization: true,
              },
            },
          },
        },
        schema: "http://localhost:4000/graphql",
      });
    });

    test("returns project config", async () => {
      expect.hasAssertions();

      const graphqlConfig = {
        projects: {
          foo: {
            schema: [
              {
                "http://localhost:4000/graphql": {
                  headers: { Authorization: true },
                },
              },
            ],
            extensions: {
              "graphql-markdown": {
                baseURL: "foo",
                loaders: { UrlLoader: "@graphql-tools/url-loader" },
              },
            },
          },
          bar: { schema: "./packages/bar/schema.graphql" },
        },
      };

      mockLoadConfig(
        graphqlConfig.projects.foo.schema,
        graphqlConfig.projects.foo.extensions,
      );

      await expect(
        CoreGraphQLConfig.loadConfiguration("foo", undefined, {
          throwOnMissing: true,
          throwOnEmpty: true,
        }),
      ).resolves.toStrictEqual({
        baseURL: "foo",
        documents: undefined,
        exclude: undefined,
        include: undefined,
        loaders: {
          UrlLoader: {
            module: "@graphql-tools/url-loader",
            options: {
              headers: {
                Authorization: true,
              },
            },
          },
        },
        schema: "http://localhost:4000/graphql",
      });
    });

    test("returns undefined if project id does not exist", async () => {
      expect.hasAssertions();

      (GraphQLConfig.loadConfig as Mock).mockResolvedValueOnce({
        getProject: vi.fn(() => {
          return undefined;
        }),
      });

      await expect(
        CoreGraphQLConfig.loadConfiguration("baz"),
      ).resolves.toBeUndefined();
    });

    test.each([[undefined], [null]])(
      "returns undefined if project id is %s",
      async (value) => {
        expect.hasAssertions();

        await expect(
          CoreGraphQLConfig.loadConfiguration(value),
        ).resolves.toBeUndefined();
        expect(GraphQLConfig.loadConfig).not.toHaveBeenCalled();
      },
    );

    test("handles conditional expressions in configuration loading", async () => {
      expect.hasAssertions();

      // Mock loadConfig to simulate different project scenarios
      const loadConfigSpy = vi.spyOn(GraphQLConfig, "loadConfig");

      // Scenario 1: Project exists and has graphql-markdown extension
      loadConfigSpy.mockResolvedValueOnce({
        getProject: vi.fn(() => {
          return {
            extension: (): any => {
              return {
                schema: "./schema.graphql",
                baseURL: "docs",
              };
            },
          };
        }),
      } as unknown as any);

      const result1 =
        await CoreGraphQLConfig.loadConfiguration("existing-project");
      expect(result1).toEqual({
        schema: "./schema.graphql",
        baseURL: "docs",
      });

      // Scenario 2: Project exists but doesn't have graphql-markdown extension
      loadConfigSpy.mockResolvedValueOnce({
        getProject: vi.fn(() => {
          return {
            extension: (): any => {
              return undefined;
            },
          };
        }),
      } as unknown as any);

      const result2 = await CoreGraphQLConfig.loadConfiguration(
        "project-without-extension",
      );
      expect(result2).toBeUndefined();

      // Scenario 3: Project doesn't exist
      loadConfigSpy.mockResolvedValueOnce({
        getProject: vi.fn(() => {
          return undefined;
        }),
      } as unknown as any);

      const result3 = await CoreGraphQLConfig.loadConfiguration(
        "non-existent-project",
      );
      expect(result3).toBeUndefined();

      // This ensures the conditional logic is properly tested
      expect(loadConfigSpy).toHaveBeenCalledTimes(3);
    });
  });
});

describe("config", () => {
  describe("buildConfig()", () => {
    afterEach(() => {
      vol.reset();
      vi.restoreAllMocks();
      vi.resetAllMocks();
    });

    test("returns config with .graphqlrc options set", async () => {
      expect.hasAssertions();

      const graphqlConfig = {
        schema: "assets/my-schema.graphql",
        extensions: {
          "graphql-markdown": {
            baseURL: "test",
          },
        },
      };

      mockLoadConfig(graphqlConfig.schema, graphqlConfig.extensions);

      const config = await buildConfig(undefined, undefined);

      expect(config).toEqual(
        expect.objectContaining({
          id: DEFAULT_OPTIONS.id,
          baseURL: graphqlConfig.extensions["graphql-markdown"].baseURL,
          diffMethod: DEFAULT_OPTIONS.diffMethod,
          docOptions: DEFAULT_OPTIONS.docOptions,
          groupByDirective: DEFAULT_OPTIONS.groupByDirective,
          homepageLocation: DEFAULT_OPTIONS.homepage,
          linkRoot: DEFAULT_OPTIONS.linkRoot,
          loaders: DEFAULT_OPTIONS.loaders,
          outputDir: join(
            DEFAULT_OPTIONS.rootPath!,
            graphqlConfig.extensions["graphql-markdown"].baseURL,
          ),
          prettify: DEFAULT_OPTIONS.pretty,
          printTypeOptions: {
            ...DEFAULT_OPTIONS.printTypeOptions,
            hierarchy: DEFAULT_HIERARCHY,
          },
          schemaLocation: graphqlConfig.schema,
          skipDocDirective: DEFAULT_OPTIONS.skipDocDirective,
          isDefaultTmpDir: true,
          tmpDir: expect.stringContaining("graphql-markdown"),
        }),
      );
    });

    test.each([
      { throwOnMissing: true, throwOnEmpty: true },
      { throwOnMissing: false, throwOnEmpty: false },
      { throwOnMissing: true, throwOnEmpty: false },
      { throwOnMissing: false, throwOnEmpty: true },
    ])(
      "returns undefined for throwOnMissing=$throwOnMissing and throwOnEmpty=$throwOnEmpty",
      async ({ throwOnMissing, throwOnEmpty }) => {
        expect.hasAssertions();

        (GraphQLConfig.loadConfig as Mock).mockResolvedValueOnce({
          config: { id: "test-project" },
        });

        const result = await CoreGraphQLConfig.loadConfiguration(
          "test",
          {},
          { throwOnMissing, throwOnEmpty },
        );

        expect(result).toBeUndefined();
      },
    );

    test("returns undefined when id is numeric value", async () => {
      expect.hasAssertions();

      const result = await CoreGraphQLConfig.loadConfiguration(
        123 as any,
        {},
        { throwOnMissing: true, throwOnEmpty: true },
      );

      expect(result).toBeUndefined();
      expect(GraphQLConfig.loadConfig).not.toHaveBeenCalled();
    });

    test("returns undefined when id is boolean value", async () => {
      expect.hasAssertions();

      const result = await CoreGraphQLConfig.loadConfiguration(
        true as any,
        {},
        { throwOnMissing: true, throwOnEmpty: true },
      );

      expect(result).toBeUndefined();
      expect(GraphQLConfig.loadConfig).not.toHaveBeenCalled();
    });

    test("returns undefined when id is empty string", async () => {
      expect.hasAssertions();

      const result = await CoreGraphQLConfig.loadConfiguration(
        "",
        {},
        { throwOnMissing: true, throwOnEmpty: true },
      );

      expect(result).toBeUndefined();
    });
  });
});
