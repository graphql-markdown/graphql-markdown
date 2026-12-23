import { GraphQLSchema } from "graphql/type";

import type { DiffMethodConfig, SchemaChange } from "@graphql-markdown/types";

import { checkSchemaChanges, refreshSchemaReference } from "../../../src/diff";

vi.mock("@graphql-markdown/diff", async () => {
  return import("../../__mocks__/@graphql-markdown/diff");
});

// A resolvable module whose mock declares the probed optional exports as
// `undefined`, simulating a diff module that does not implement them. The
// keys must be declared: the Vitest module mocker throws when a mocked module
// is asked for an export its factory did not declare.
vi.mock("@graphql-markdown/diff-inspector", () => {
  return {
    checkSchemaChanges: vi.fn(),
    validateOptions: undefined,
    updateSchemaReference: undefined,
    getSchemaChanges: undefined,
  };
});

import * as diff from "@graphql-markdown/diff";

describe("diff", () => {
  describe("checkSchemaChanges()", () => {
    beforeEach(() => {
      // silent console
      vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.resetAllMocks();
    });

    const config: DiffMethodConfig = {
      module: "@graphql-markdown/diff",
      method: "SCHEMA-DIFF",
    };

    test("returns the check result when the diff module is resolved", async () => {
      expect.assertions(3);

      vi.spyOn(diff, "checkSchemaChanges").mockResolvedValueOnce(true);

      const result = await checkSchemaChanges(
        new GraphQLSchema({}),
        "/tmp",
        config,
      );

      expect(result.changed).toBe(true);
      expect(result.changes).toBeUndefined();
      expect(result.module).toBe(diff);
    });

    test("returns changed: false when checkSchemaChanges resolves false", async () => {
      expect.assertions(1);

      vi.spyOn(diff, "checkSchemaChanges").mockResolvedValueOnce(false);

      const result = await checkSchemaChanges(
        new GraphQLSchema({}),
        "/tmp",
        config,
      );

      expect(result.changed).toBe(false);
    });

    test("captures the changes reported by the module getSchemaChanges export", async () => {
      expect.assertions(1);

      const changes: SchemaChange[] = [
        {
          type: "FIELD_REMOVED",
          message: "Field 'a' was removed",
          path: "Query.a",
          criticality: { level: "BREAKING" },
        },
      ];
      vi.spyOn(diff, "checkSchemaChanges").mockResolvedValueOnce(true);
      vi.spyOn(diff, "getSchemaChanges").mockResolvedValueOnce(changes);

      const result = await checkSchemaChanges(
        new GraphQLSchema({}),
        "/tmp",
        config,
      );

      expect(result.changes).toStrictEqual(changes);
    });

    test("passes the method and the merged options to the diff module", async () => {
      expect.assertions(2);

      const schema = new GraphQLSchema({});
      const spy = vi
        .spyOn(diff, "checkSchemaChanges")
        .mockResolvedValueOnce(true);

      await checkSchemaChanges(
        schema,
        "/tmp",
        { ...config, options: { moduleOption: true } },
        { isDefaultTmpDir: true },
      );

      expect(spy).toHaveBeenCalledWith(schema, "/tmp", "SCHEMA-DIFF", {
        moduleOption: true,
        isDefaultTmpDir: true,
      });

      await checkSchemaChanges(schema, "/tmp", config);

      expect(spy).toHaveBeenCalledWith(
        schema,
        "/tmp",
        "SCHEMA-DIFF",
        undefined,
      );
    });

    test("calls validateOptions before the first comparison only", async () => {
      expect.assertions(2);

      const spy = vi.spyOn(diff, "validateOptions");
      // Unique method: validated options are cached per
      // (module, method, options) tuple for the whole test file.
      const validateConfig: DiffMethodConfig = {
        module: "@graphql-markdown/diff",
        method: "VALIDATE-ME",
        options: { moduleOption: true },
      };

      await checkSchemaChanges(new GraphQLSchema({}), "/tmp", validateConfig);
      await checkSchemaChanges(new GraphQLSchema({}), "/tmp", validateConfig);

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith("VALIDATE-ME", { moduleOption: true });
    });

    test("rejects when the diff module package cannot be resolved", async () => {
      expect.assertions(1);

      await expect(
        checkSchemaChanges(new GraphQLSchema({}), "/tmp", {
          module: "foobar",
          method: "SCHEMA-DIFF",
        }),
      ).rejects.toThrow(
        /Cannot find module 'foobar' from @graphql-markdown\/core/,
      );
    });

    test("rejects when the module is not a valid diff module", async () => {
      expect.assertions(1);

      // `@graphql-markdown/logger` resolves but exports no `checkSchemaChanges`.
      await expect(
        checkSchemaChanges(new GraphQLSchema({}), "/tmp", {
          module: "@graphql-markdown/logger",
          method: "SCHEMA-DIFF",
        }),
      ).rejects.toThrow(
        "Module '@graphql-markdown/logger' does not export a 'checkSchemaChanges' function: it is not a valid diff module.",
      );
    });

    test("propagates errors thrown by checkSchemaChanges", async () => {
      expect.assertions(1);

      vi.spyOn(diff, "checkSchemaChanges").mockRejectedValueOnce(
        new Error("Test error"),
      );

      await expect(
        checkSchemaChanges(new GraphQLSchema({}), "/tmp", config),
      ).rejects.toThrow("Test error");
    });

    describe("refreshSchemaReference()", () => {
      beforeEach(() => {
        vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
      });

      afterEach(() => {
        vi.restoreAllMocks();
        vi.resetAllMocks();
      });

      test("passes the diff options to the diff module", async () => {
        expect.assertions(1);

        const schema = new GraphQLSchema({});
        const spy = vi
          .spyOn(diff, "updateSchemaReference")
          .mockResolvedValueOnce(undefined);

        await refreshSchemaReference(
          schema,
          "/tmp",
          { ...config, options: { moduleOption: true } },
          { isDefaultTmpDir: true },
        );

        expect(spy).toHaveBeenCalledWith(schema, "/tmp", "SCHEMA-DIFF", {
          moduleOption: true,
          isDefaultTmpDir: true,
        });
      });

      test("calls the diff module updateSchemaReference", async () => {
        expect.assertions(1);

        const schema = new GraphQLSchema({});
        const spy = vi
          .spyOn(diff, "updateSchemaReference")
          .mockResolvedValueOnce(undefined);

        await refreshSchemaReference(schema, "/tmp", config);

        expect(spy).toHaveBeenCalledWith(
          schema,
          "/tmp",
          "SCHEMA-DIFF",
          undefined,
        );
      });

      test("returns silently if the module has no updateSchemaReference export", async () => {
        expect.assertions(1);

        const logSpy = vi.spyOn(console, "warn");

        await refreshSchemaReference(new GraphQLSchema({}), "/tmp", {
          module: "@graphql-markdown/diff-inspector",
          method: "SCHEMA-DIFF",
        });

        expect(logSpy).not.toHaveBeenCalled();
      });

      test("logs a warning if the update throws", async () => {
        expect.assertions(1);

        const logSpy = vi.spyOn(console, "warn");
        vi.spyOn(diff, "updateSchemaReference").mockRejectedValueOnce(
          new Error("disk full"),
        );

        await refreshSchemaReference(new GraphQLSchema({}), "/tmp", config);

        expect(logSpy).toHaveBeenCalledWith(
          'Cannot update the schema reference in "/tmp": disk full',
        );
      });

      test("logs a warning if the module cannot be loaded", async () => {
        expect.assertions(1);

        const logSpy = vi.spyOn(console, "warn");

        await refreshSchemaReference(new GraphQLSchema({}), "/tmp", {
          module: "foobar",
          method: "SCHEMA-DIFF",
        });

        expect(logSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            "Cannot update the schema reference in \"/tmp\": Cannot find module 'foobar' from @graphql-markdown/core",
          ),
        );
      });
    });

    describe("diff computation errors", () => {
      beforeEach(() => {
        vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
      });

      afterEach(() => {
        vi.restoreAllMocks();
        vi.resetAllMocks();
      });

      test("throws when checkSchemaChanges throws", async () => {
        expect.assertions(1);

        const explicitConfig: DiffMethodConfig = {
          module: "@graphql-markdown/diff",
          method: "SCHEMA-DIFF",
        };

        vi.spyOn(diff, "getSchemaChanges").mockResolvedValueOnce(undefined);
        vi.spyOn(diff, "checkSchemaChanges").mockRejectedValueOnce(
          new Error("disk full"),
        );

        await expect(
          checkSchemaChanges(new GraphQLSchema({}), "/tmp", explicitConfig),
        ).rejects.toThrow("disk full");
      });
    });

    describe("M4: single diff call optimization", () => {
      beforeEach(() => {
        vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
      });

      afterEach(() => {
        vi.restoreAllMocks();
        vi.resetAllMocks();
      });

      const config: DiffMethodConfig = {
        module: "@graphql-markdown/diff",
        method: "SCHEMA-DIFF",
      };

      test("derives changed from getSchemaChanges without calling checkSchemaChanges when changes are returned", async () => {
        expect.assertions(3);

        const changes: SchemaChange[] = [
          {
            type: "FIELD_REMOVED",
            message: "Field 'a' was removed",
            path: "Query.a",
            criticality: { level: "BREAKING" },
          },
        ];
        vi.spyOn(diff, "getSchemaChanges").mockResolvedValueOnce(changes);
        const checkSpy = vi.spyOn(diff, "checkSchemaChanges");

        const result = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/tmp",
          config,
        );

        expect(result.changed).toBe(true);
        expect(result.changes).toStrictEqual(changes);
        expect(checkSpy).not.toHaveBeenCalled();
      });

      test("derives changed: false from an empty getSchemaChanges result without calling checkSchemaChanges", async () => {
        expect.assertions(2);

        vi.spyOn(diff, "getSchemaChanges").mockResolvedValueOnce([]);
        const checkSpy = vi.spyOn(diff, "checkSchemaChanges");

        const result = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/tmp",
          config,
        );

        expect(result.changed).toBe(false);
        expect(checkSpy).not.toHaveBeenCalled();
      });

      test("falls back to checkSchemaChanges when getSchemaChanges returns undefined", async () => {
        expect.assertions(2);

        vi.spyOn(diff, "getSchemaChanges").mockResolvedValueOnce(undefined);
        const checkSpy = vi
          .spyOn(diff, "checkSchemaChanges")
          .mockResolvedValueOnce(false);

        const result = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/tmp",
          config,
        );

        expect(result.changed).toBe(false);
        expect(checkSpy).toHaveBeenCalledTimes(1);
      });
    });
  });
});
