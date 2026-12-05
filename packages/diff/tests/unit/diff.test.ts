import { vol } from "memfs";

vi.mock("node:fs/promises", async () => {
  const mockedFsPromises = await import("../__mocks__/node:fs/promises");
  return mockedFsPromises.default;
});

import type { DiffMethodName } from "@graphql-markdown/types";

import { GraphQLSchema } from "graphql/type";

vi.mock("graphql/utilities");
import * as graphql from "graphql/utilities";

vi.mock("@graphql-tools/load");
import * as graphqlLoad from "@graphql-tools/load";

vi.mock("@graphql-inspector/core");
import * as inspector from "@graphql-inspector/core";
import type { Change } from "@graphql-inspector/core/diff/changes/change";

import {
  checkSchemaChanges,
  CompareMethod,
  SCHEMA_HASH_FILE,
  SCHEMA_REF,
  updateSchemaReference,
} from "../../src/index";

describe("lib", () => {
  describe("diff", () => {
    beforeEach(() => {
      vol.fromJSON({
        "/output": null,
      });
    });

    afterEach(() => {
      vol.reset();
      vi.restoreAllMocks();
      vi.resetAllMocks();
    });

    describe("updateSchemaReference()", () => {
      test("writes the schema file for CompareMethod.DIFF", async () => {
        expect.assertions(1);

        vi.spyOn(graphql, "printSchema").mockImplementation(() => {
          return "schema";
        });

        await updateSchemaReference(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(vol.readFileSync(`/output/${SCHEMA_REF}`, "utf8")).toBe(
          "schema",
        );
      });

      test("writes the hash file for CompareMethod.HASH", async () => {
        expect.assertions(1);

        vi.spyOn(graphql, "printSchema").mockImplementation(() => {
          return "schema";
        });

        await updateSchemaReference(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );

        expect(vol.readFileSync(`/output/${SCHEMA_HASH_FILE}`, "utf8")).toBe(
          "df0ad6e43880f09c90ebf95f19110178aba6890df0010ebda7485029e2b543b4",
        );
      });

      test.each([CompareMethod.FORCE, CompareMethod.NONE])(
        "writes nothing for %s",
        async (method) => {
          expect.assertions(1);

          await updateSchemaReference(
            new GraphQLSchema({}),
            "/output",
            method as DiffMethodName,
          );

          expect(vol.readdirSync("/output")).toHaveLength(0);
        },
      );
    });

    describe("checkSchemaChanges()", () => {
      test("returns true if no valid comparison method is selected", async () => {
        expect.assertions(1);

        vi.spyOn(graphql, "printSchema").mockImplementationOnce(() => {
          return "schema";
        });

        const check: boolean = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          "FOOBAR" as DiffMethodName,
        );

        expect(check).toBeTruthy();
      });

      test("returns true if CompareMethod.HASH comparison differs", async () => {
        expect.assertions(1);

        const printSchema = vi.spyOn(graphql, "printSchema");
        printSchema.mockImplementationOnce(() => {
          return "schema";
        });

        vol.fromJSON({
          [`${"/output"}/${SCHEMA_HASH_FILE}`]: "",
        });

        printSchema.mockImplementationOnce(() => {
          return "schema-new";
        });
        const check = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );

        expect(check).toBeTruthy();
      });

      test("returns false if CompareMethod.HASH comparison is equals", async () => {
        expect.assertions(1);

        vi.spyOn(graphql, "printSchema").mockImplementation(() => {
          return "schema";
        });

        vol.fromJSON({
          [`${"/output"}/${SCHEMA_HASH_FILE}`]:
            "df0ad6e43880f09c90ebf95f19110178aba6890df0010ebda7485029e2b543b4",
        });

        const check = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );

        expect(check).toBeFalsy();
      });

      test("returns true if CompareMethod.HASH comparison has no reference hash file", async () => {
        expect.assertions(1);

        vi.spyOn(graphql, "printSchema").mockImplementation(() => {
          return "schema";
        });

        vol.fromJSON({
          [`${"/output"}/${SCHEMA_REF}`]: "schema",
        });

        const check = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );

        expect(check).toBeTruthy();
      });

      test("returns true if CompareMethod.DIFF comparison differs", async () => {
        expect.assertions(1);

        vi.spyOn(graphql, "printSchema").mockImplementationOnce(() => {
          return "schema";
        });
        vi.spyOn(graphqlLoad, "loadSchema").mockImplementationOnce(async () => {
          return new GraphQLSchema({});
        });
        const changes: Change[] = [];
        changes.push({
          message: "",
          type: "",
          meta: "",
          criticality: { level: inspector.CriticalityLevel.Breaking },
        });
        vi.spyOn(inspector, "diff").mockImplementationOnce(async () => {
          return changes;
        });

        vol.fromJSON({
          [`${"/output"}/${SCHEMA_REF}`]: "schema",
        });

        const check = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(check).toBeTruthy();
      });

      test("returns false if CompareMethod.DIFF comparison is equals", async () => {
        expect.assertions(1);

        vi.spyOn(graphql, "printSchema").mockImplementationOnce(() => {
          return "schema";
        });
        vi.spyOn(graphqlLoad, "loadSchema").mockImplementationOnce(async () => {
          return new GraphQLSchema({});
        });
        vi.spyOn(inspector, "diff").mockImplementationOnce(async () => {
          return [];
        });

        vol.fromJSON({
          [`${"/output"}/${SCHEMA_REF}`]: "schema",
        });

        const check = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(check).toBeFalsy();
      });

      test("returns true if CompareMethod.DIFF no schema introspection file exists", async () => {
        expect.assertions(1);

        vi.spyOn(graphql, "printSchema").mockImplementationOnce(() => {
          return "schema";
        });
        vi.spyOn(graphqlLoad, "loadSchema").mockImplementationOnce(async () => {
          return new GraphQLSchema({});
        });
        vi.spyOn(inspector, "diff").mockImplementationOnce(async () => {
          return [];
        });

        const check = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(check).toBeTruthy();
      });
    });
  });
});
