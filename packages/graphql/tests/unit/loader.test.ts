import { loadSchema as gqlToolsLoadSchema } from "@graphql-tools/load";
import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import type { GraphQLSchema } from "graphql/type";

import type { LoaderOption } from "@graphql-markdown/types";

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { getDocumentLoaders, loadSchema } from "../../src/loader";

const SCHEMA_FILE = require.resolve("../__data__/tweet.graphql");
const SCHEMA_CUSTOM_ROOT_FILE =
  require.resolve("../__data__/schema_with_custom_root_types.graphql");

describe("loader", () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    schema = await gqlToolsLoadSchema(SCHEMA_FILE, {
      loaders: [new GraphQLFileLoader()],
    });
  });

  describe("loadSchema()", () => {
    test("returns valid schema", async () => {
      expect.hasAssertions();

      const testSchema = await loadSchema(SCHEMA_FILE, {
        loaders: [new GraphQLFileLoader()],
      });
      expect(JSON.stringify(testSchema)).toBe(JSON.stringify(schema));
    });

    test("returns valid schema with custom root type", async () => {
      expect.hasAssertions();

      const testSchema = await loadSchema(SCHEMA_CUSTOM_ROOT_FILE, {
        loaders: [new GraphQLFileLoader()],
        rootTypes: { query: "Root", subscription: "" },
      });

      expect(testSchema.getQueryType()!.name).toBe("Root");
      expect(testSchema.getMutationType()).toBeUndefined();
      expect(testSchema.getSubscriptionType()).toBeUndefined();
    });

    test("does not mutate the caller options and strips rootTypes before loading", async () => {
      expect.hasAssertions();

      const loadSpy = vi.fn().mockResolvedValue(schema);
      vi.doMock("@graphql-tools/load", () => {
        return { loadSchema: loadSpy };
      });
      vi.resetModules();

      try {
        const { loadSchema: isolatedLoadSchema } =
          await import("../../src/loader");
        const options = {
          loaders: [new GraphQLFileLoader()],
          rootTypes: { query: "Root" },
        };

        await isolatedLoadSchema(SCHEMA_CUSTOM_ROOT_FILE, options);

        expect(options).toHaveProperty("rootTypes", { query: "Root" });
        expect(loadSpy).toHaveBeenCalledTimes(1);
        const receivedOptions = loadSpy.mock.calls[0][1] as Record<
          string,
          unknown
        >;
        expect(receivedOptions).not.toHaveProperty("rootTypes");
        expect(receivedOptions).toHaveProperty("loaders");
      } finally {
        vi.doUnmock("@graphql-tools/load");
        vi.resetModules();
      }
    });
  });

  describe("getDocumentLoaders()", () => {
    test("keeps configuration order when module imports resolve out of order", async () => {
      expect.hasAssertions();

      class SlowLoader {}
      class FastLoader {}
      vi.doMock("@graphql-tools/graphql-file-loader", async () => {
        await new Promise((resolve) => {
          return setTimeout(resolve, 50);
        });
        return { SlowLoader };
      });
      vi.doMock("@graphql-tools/json-file-loader", () => {
        return { FastLoader };
      });

      try {
        const documentLoaders = await getDocumentLoaders({
          SlowLoader: {
            module: "@graphql-tools/graphql-file-loader",
            options: { shared: "first", onlyFirst: 1 },
          },
          FastLoader: {
            module: "@graphql-tools/json-file-loader",
            options: { shared: "second", onlySecond: 2 },
          },
        } as unknown as LoaderOption);

        const { loaders, ...loaderOptions } = documentLoaders!;

        expect(loaders).toHaveLength(2);
        expect(loaders![0]).toBeInstanceOf(SlowLoader);
        expect(loaders![1]).toBeInstanceOf(FastLoader);
        expect(loaderOptions).toStrictEqual({
          shared: "second",
          onlyFirst: 1,
          onlySecond: 2,
        });
      } finally {
        vi.doUnmock("@graphql-tools/graphql-file-loader");
        vi.doUnmock("@graphql-tools/json-file-loader");
      }
    });

    test("returns loaders when plugin config loaders format is a string", async () => {
      expect.hasAssertions();

      const loaderList = {
        GraphQLFileLoader: "@graphql-tools/graphql-file-loader",
      } as LoaderOption;
      const documentLoaders = await getDocumentLoaders(loaderList);

      expect(documentLoaders).toBeDefined();
      const { loaders, ...loaderOptions } = documentLoaders!;

      expect(loaders).toMatchObject([new GraphQLFileLoader()]);
      expect(loaderOptions).toMatchObject({});
    });

    test("returns loaders and configuration when plugin config loaders format is an object", async () => {
      expect.hasAssertions();

      const loaderList = {
        GraphQLFileLoader: {
          module: "@graphql-tools/graphql-file-loader",
          options: {
            option1: true,
          },
        },
      } as LoaderOption;
      const documentLoaders = await getDocumentLoaders(loaderList);

      expect(documentLoaders).toBeDefined();
      const { loaders, ...loaderOptions } = documentLoaders!;

      expect(loaders).toMatchObject([new GraphQLFileLoader()]);
      expect(loaderOptions).toMatchObject({
        option1: true,
      });
    });

    test("loads a relative loader path from the current working directory", async () => {
      expect.hasAssertions();

      const projectDir = await mkdtemp(join(tmpdir(), "gqlmd-loader-"));
      const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(projectDir);
      try {
        await mkdir(join(projectDir, "lib"));
        await writeFile(
          join(projectDir, "lib", "local-loader.mjs"),
          'export class LocalLoader { loaderId() { return "local"; } }\n',
        );

        const documentLoaders = await getDocumentLoaders({
          LocalLoader: "./lib/local-loader.mjs",
        } as LoaderOption);

        expect(documentLoaders?.loaders).toHaveLength(1);
        expect(documentLoaders?.loaders[0]).toHaveProperty("loaderId");
      } finally {
        cwdSpy.mockRestore();
        await rm(projectDir, { recursive: true, force: true });
      }
    });

    test("throw an error when loader list is invalid", async () => {
      expect.hasAssertions();

      const loaderList = { GraphQLFileLoader: {} } as LoaderOption;
      await expect(getDocumentLoaders(loaderList)).rejects.toThrow(
        `Wrong format for plugin loader "GraphQLFileLoader", it should be {module: String, options?: Object}`,
      );
    });
  });
});
