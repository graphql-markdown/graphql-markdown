import { GraphQLSchema } from "graphql/type";

import type { DiffMethodName } from "@graphql-markdown/types";

import { hasChanges, updateSchemaReference } from "../../src/diff";

vi.mock("@graphql-markdown/diff", async () => {
  return import("../__mocks__/@graphql-markdown/diff");
});
import * as diff from "@graphql-markdown/diff";

describe("diff", () => {
  describe("hasChanges()", () => {
    beforeEach(() => {
      // silent console
      vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.resetAllMocks();
    });

    test.each([[undefined], [null]])(
      "returns true if diffMethod is %s",
      async (value: unknown) => {
        expect.assertions(2);

        const logSpy = vi.spyOn(console, "warn");

        await expect(
          hasChanges(new GraphQLSchema({}), "", value as DiffMethodName),
        ).resolves.toBeTruthy();
        expect(logSpy).not.toHaveBeenCalled();
      },
    );

    test.each([[undefined], [null]])(
      "returns true if diffModule is %s",
      async (value) => {
        expect.assertions(2);

        const logSpy = vi.spyOn(console, "warn");

        vi.spyOn(diff, "checkSchemaChanges").mockResolvedValueOnce(true);

        await expect(
          hasChanges(
            new GraphQLSchema({}),
            "",
            "NONE" as DiffMethodName,
            value,
          ),
        ).resolves.toBeTruthy();
        expect(logSpy).not.toHaveBeenCalled();
      },
    );

    test("returns true if diff module package not resolved", async () => {
      expect.assertions(2);

      const logSpy = vi.spyOn(console, "warn");

      vi.spyOn(diff, "checkSchemaChanges").mockResolvedValueOnce(true);

      await expect(
        hasChanges(
          new GraphQLSchema({}),
          "",
          "NONE" as DiffMethodName,
          "foobar",
        ),
      ).resolves.toBeTruthy();
      expect(logSpy).toHaveBeenCalledWith(
        "Cannot find module 'foobar' from @graphql-markdown/core!",
      );
    });

    test("returns boolean if diff module package resolved", async () => {
      expect.assertions(2);

      const logSpy = vi.spyOn(console, "warn");

      vi.spyOn(diff, "checkSchemaChanges").mockResolvedValueOnce(true);

      const result = await hasChanges(
        new GraphQLSchema({}),
        "",
        "FORCE" as DiffMethodName,
      );

      expect(typeof result === "boolean").toBeTruthy();
      expect(logSpy).not.toHaveBeenCalled();
    });

    test("returns true if checkSchemaChanges throws error", async () => {
      expect.assertions(2);

      const logSpy = vi.spyOn(console, "warn");
      vi.spyOn(diff, "checkSchemaChanges").mockRejectedValueOnce(
        new Error("Test error"),
      );

      const result = await hasChanges(
        new GraphQLSchema({}),
        "",
        "breaking" as DiffMethodName,
      );

      expect(result).toBeTruthy();
      expect(logSpy).toHaveBeenCalledWith(
        "Cannot find module '@graphql-markdown/diff' from @graphql-markdown/core!",
      );
    });

    test("passes saveMissingReference: false to checkSchemaChanges", async () => {
      expect.assertions(1);

      const spy = vi
        .spyOn(diff, "checkSchemaChanges")
        .mockResolvedValueOnce(false);

      await hasChanges(
        new GraphQLSchema({}),
        "",
        "breaking" as DiffMethodName,
        undefined,
        { isDefaultTmpDir: true },
      );

      expect(spy).toHaveBeenCalledWith(expect.anything(), "", "breaking", {
        isDefaultTmpDir: true,
        saveMissingReference: false,
      });
    });

    test("returns value from checkSchemaChanges if successful", async () => {
      expect.assertions(2);

      const logSpy = vi.spyOn(console, "warn");
      vi.spyOn(diff, "checkSchemaChanges").mockResolvedValueOnce(false);

      const result = await hasChanges(
        new GraphQLSchema({}),
        "",
        "breaking" as DiffMethodName,
      );

      expect(result).toBeFalsy();
      expect(logSpy).not.toHaveBeenCalled();
    });

    describe("updateSchemaReference()", () => {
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

        await updateSchemaReference(
          schema,
          "/tmp",
          "SCHEMA-DIFF" as DiffMethodName,
          undefined,
          { isDefaultTmpDir: true },
        );

        expect(spy).toHaveBeenCalledWith(schema, "/tmp", "SCHEMA-DIFF", {
          isDefaultTmpDir: true,
        });
      });

      test("calls the diff module updateSchemaReference", async () => {
        expect.assertions(1);

        const schema = new GraphQLSchema({});
        const spy = vi
          .spyOn(diff, "updateSchemaReference")
          .mockResolvedValueOnce(undefined);

        await updateSchemaReference(
          schema,
          "/tmp",
          "SCHEMA-DIFF" as DiffMethodName,
        );

        expect(spy).toHaveBeenCalledWith(
          schema,
          "/tmp",
          "SCHEMA-DIFF",
          undefined,
        );
      });

      test.each([[undefined], [null]])(
        "does nothing if diffMethod is %s",
        async (value: unknown) => {
          expect.assertions(1);

          const spy = vi.spyOn(diff, "updateSchemaReference");

          await updateSchemaReference(
            new GraphQLSchema({}),
            "/tmp",
            value as DiffMethodName,
          );

          expect(spy).not.toHaveBeenCalled();
        },
      );

      test("does nothing if diffModule is not a string", async () => {
        expect.assertions(2);

        const warnSpy = vi.spyOn(console, "warn");
        const spy = vi.spyOn(diff, "updateSchemaReference");

        await updateSchemaReference(
          new GraphQLSchema({}),
          "/tmp",
          "SCHEMA-DIFF" as DiffMethodName,
          null,
        );

        expect(spy).not.toHaveBeenCalled();
        expect(warnSpy).not.toHaveBeenCalled();
      });

      test("returns silently if the module has no updateSchemaReference export", async () => {
        expect.assertions(1);

        const logSpy = vi.spyOn(console, "warn");
        vi.doMock("@graphql-markdown/diff", () => {
          return {
            checkSchemaChanges: vi.fn(),
            updateSchemaReference: undefined,
          };
        });

        try {
          await updateSchemaReference(
            new GraphQLSchema({}),
            "/tmp",
            "SCHEMA-DIFF" as DiffMethodName,
          );

          expect(logSpy).not.toHaveBeenCalled();
        } finally {
          vi.doMock("@graphql-markdown/diff", async () => {
            return import("../__mocks__/@graphql-markdown/diff");
          });
        }
      });

      test("logs a warning if the update throws", async () => {
        expect.assertions(1);

        const logSpy = vi.spyOn(console, "warn");
        vi.spyOn(diff, "updateSchemaReference").mockRejectedValueOnce(
          new Error("disk full"),
        );

        await updateSchemaReference(
          new GraphQLSchema({}),
          "/tmp",
          "SCHEMA-DIFF" as DiffMethodName,
        );

        expect(logSpy).toHaveBeenCalledWith(
          'Cannot update the schema reference in "/tmp": disk full',
        );
      });
    });
  });
});
