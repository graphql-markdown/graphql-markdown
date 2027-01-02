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

  describe("loadSchema() errors", () => {
    test("rejects with the same error, its credentials masked", async () => {
      expect.hasAssertions();

      const location = "https://user:pass@x.test/graphql?SECRET";
      const failure = new Error(`Unable to load ${location}`);
      vi.doMock("@graphql-tools/load", () => {
        return { loadSchema: vi.fn().mockRejectedValue(failure) };
      });
      vi.resetModules();

      try {
        const { loadSchema: isolatedLoadSchema } =
          await import("../../src/loader");

        await expect(
          isolatedLoadSchema(location, { loaders: [] }),
        ).rejects.toBe(failure);
        expect(failure.message).toBe(
          "Unable to load https://***:***@x.test/graphql?***",
        );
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

    describe("module specifier validation", () => {
      const controlCharMessage = (spec: string): string => {
        return `Invalid module specifier "${spec}" for "loaders.X": leading or trailing whitespace, or control characters, are not allowed. Use a bare package name or a path relative to the current working directory, starting with "./" or "../".`;
      };
      const schemeMessage = (spec: string, scheme: string): string => {
        return `Invalid module specifier "${spec}" for "loaders.X": the "${scheme}:" URL scheme is not allowed. Use a bare package name or a path relative to the current working directory, starting with "./" or "../".`;
      };

      test.each([
        [" data:text/javascript,1"],
        ["data:text/javascript,1 "],
        ["da\tta:text/javascript,1"],
        ["\u0001pkg"],
        ["pkg\u001f"],
      ])("rejects strippable characters in %j", async (spec) => {
        expect.hasAssertions();

        await expect(
          getDocumentLoaders({ X: spec } as LoaderOption),
        ).rejects.toThrow(controlCharMessage(spec));
        await expect(
          getDocumentLoaders({ X: { module: spec } } as LoaderOption),
        ).rejects.toThrow(controlCharMessage(spec));
      });

      test.each([
        ["data:text/javascript,1", "data"],
        ["https://example.com/x.mjs", "https"],
        ["node:fs", "node"],
        ["a1+.-b:rest", "a1+.-b"],
        ["AB:rest", "AB"],
      ])("rejects URL scheme in %s", async (spec, scheme) => {
        expect.hasAssertions();

        await expect(
          getDocumentLoaders({ X: spec } as LoaderOption),
        ).rejects.toThrow(schemeMessage(spec, scheme));
        await expect(
          getDocumentLoaders({ X: { module: spec } } as LoaderOption),
        ).rejects.toThrow(schemeMessage(spec, scheme));
      });

      test("does not treat a single-letter drive prefix or inner space as invalid", async () => {
        expect.hasAssertions();

        // Passes validation, then fails at import (module not found), not on the guard.
        for (const spec of [
          "C:/missing-loader.mjs",
          "./dir with space/x.mjs",
        ]) {
          await expect(
            getDocumentLoaders({ X: spec } as LoaderOption),
          ).rejects.not.toThrow(/Invalid module specifier/);
        }
      });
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
