import { vol } from "memfs";

vi.mock("node:fs/promises", async () => {
  const mockedFsPromises = await import("../__mocks__/node:fs/promises");
  return mockedFsPromises.default;
});

import type { DiffMethodName } from "@graphql-markdown/types";

import * as fsp from "node:fs/promises";
import { buildSchema } from "graphql";
import { GraphQLSchema } from "graphql/type";

vi.mock("@graphql-tools/load");
import * as graphqlLoad from "@graphql-tools/load";

vi.mock("@graphql-inspector/core");
import * as inspector from "@graphql-inspector/core";
import type { Change } from "@graphql-inspector/core/diff/changes/change";

import {
  checkSchemaChanges,
  compareSchemas,
  CompareMethod,
  getSchemaChanges,
  getSchemaHash,
  mapChangeToSchemaChange,
  printSchemaReference,
  resetUnloadableReferenceWarnings,
  ensureReferenceDir,
  ensureSafeDir,
  writeReferenceAtomically,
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
      resetUnloadableReferenceWarnings();
      vol.reset();
      vi.restoreAllMocks();
      vi.resetAllMocks();
    });

    describe("updateSchemaReference()", () => {
      test("writes the schema file for CompareMethod.DIFF", async () => {
        expect.assertions(1);

        await updateSchemaReference(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(vol.readFileSync(`/output/${SCHEMA_REF}`, "utf8")).toBe(
          printSchemaReference(new GraphQLSchema({})),
        );
      });

      test("overwrites an existing reference", async () => {
        expect.assertions(1);

        vol.fromJSON({ [`/output/${SCHEMA_HASH_FILE}`]: "old" });
        await updateSchemaReference(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );

        expect(vol.readFileSync(`/output/${SCHEMA_HASH_FILE}`, "utf8")).toBe(
          getSchemaHash(new GraphQLSchema({})),
        );
      });

      test("writes the hash file for CompareMethod.HASH", async () => {
        expect.assertions(1);

        await updateSchemaReference(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );

        expect(vol.readFileSync(`/output/${SCHEMA_HASH_FILE}`, "utf8")).toBe(
          getSchemaHash(new GraphQLSchema({})),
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

    describe("safe default folder", () => {
      const uid = process.getuid?.() ?? 0;
      const dir = "/cache/graphql-markdown-1/diff/abc";
      const stats = (over: Record<string, unknown> = {}) => {
        return {
          isSymbolicLink: () => {
            return false;
          },
          isDirectory: () => {
            return true;
          },
          uid,
          mode: 0o40700,
          ...over,
        } as unknown as Awaited<ReturnType<typeof fsp.lstat>>;
      };

      test("reads and writes the reference after tightening", async () => {
        expect.assertions(2);
        vol.fromJSON({ [`${dir}/${SCHEMA_HASH_FILE}`]: "old" });
        let loose = true;
        vi.spyOn(fsp, "chmod").mockImplementation(async () => {
          loose = false;
        });
        vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
          // The cache root is shared infrastructure, always reported safe.
          if (String(path) === "/cache") {
            return stats();
          }
          return stats(loose ? { mode: 0o40775 } : {});
        });
        await expect(
          checkSchemaChanges(
            new GraphQLSchema({}),
            dir,
            CompareMethod.HASH as DiffMethodName,
            { isDefaultTmpDir: true },
          ),
        ).resolves.toBe(true);
        await updateSchemaReference(
          new GraphQLSchema({}),
          dir,
          CompareMethod.HASH as DiffMethodName,
          { isDefaultTmpDir: true },
        );
        expect(vol.readFileSync(`${dir}/${SCHEMA_HASH_FILE}`, "utf8")).not.toBe(
          "old",
        );
      });

      test("does not trust the reference of a tightened folder, then trusts it next run", async () => {
        expect.assertions(4);
        vol.fromJSON({ [`${dir}/${SCHEMA_HASH_FILE}`]: "planted" });
        let loose = true;
        vi.spyOn(fsp, "chmod").mockImplementation(async () => {
          loose = false;
        });
        vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
          if (String(path) === "/cache") {
            return stats();
          }
          return stats(loose ? { mode: 0o40775 } : {});
        });
        const read = vi.spyOn(fsp, "readFile");
        const run = async () => {
          return checkSchemaChanges(
            new GraphQLSchema({}),
            dir,
            CompareMethod.HASH as DiffMethodName,
            { isDefaultTmpDir: true },
          );
        };

        await expect(run()).resolves.toBe(true);
        expect(read).not.toHaveBeenCalled();
        await updateSchemaReference(
          new GraphQLSchema({}),
          dir,
          CompareMethod.HASH as DiffMethodName,
          { isDefaultTmpDir: true },
        );
        await expect(run()).resolves.toBe(false);
        expect(read).toHaveBeenCalledTimes(1);
      });

      test("deletes the references of a tightened folder", async () => {
        expect.assertions(5);
        vol.fromJSON({
          [`${dir}/${SCHEMA_REF}`]: "planted",
          [`${dir}/${SCHEMA_HASH_FILE}`]: "planted",
          [`${dir}/${SCHEMA_REF}.1.tmp`]: "planted",
          [`${dir}/keep.txt`]: "other",
        });
        let loose = true;
        vi.spyOn(fsp, "chmod").mockImplementation(async () => {
          loose = false;
        });
        vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
          if (String(path) === "/cache") {
            return stats();
          }
          return stats(loose ? { mode: 0o40775 } : {});
        });
        await expect(ensureReferenceDir(dir, true)).resolves.toBe("tightened");
        expect(vol.existsSync(`${dir}/${SCHEMA_REF}`)).toBe(false);
        expect(vol.existsSync(`${dir}/${SCHEMA_HASH_FILE}`)).toBe(false);
        expect(vol.existsSync(`${dir}/${SCHEMA_REF}.1.tmp`)).toBe(false);
        // a failed update leaves nothing to trust: the next run is "safe" but changed
        await expect(
          checkSchemaChanges(
            new GraphQLSchema({}),
            dir,
            CompareMethod.HASH as DiffMethodName,
            { isDefaultTmpDir: true },
          ),
        ).resolves.toBe(true);
      });

      test("refuses a tightened folder whose references cannot be deleted", async () => {
        expect.assertions(1);
        vol.fromJSON({ [`${dir}/${SCHEMA_REF}`]: "planted" });
        vi.spyOn(fsp, "chmod").mockResolvedValue(undefined);
        let calls = 0;
        vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
          if (String(path) === "/cache") {
            return stats();
          }
          return stats(calls++ === 0 ? { mode: 0o40775 } : {});
        });
        vi.spyOn(fsp, "unlink").mockRejectedValue(
          Object.assign(new Error("EACCES"), { code: "EACCES" }),
        );
        await expect(ensureReferenceDir(dir, true)).resolves.toBe("unsafe");
      });

      test("logs the warning unless quiet", async () => {
        expect.assertions(2);
        vi.spyOn(fsp, "lstat").mockResolvedValue(stats({ mode: 0o40775 }));
        vi.spyOn(fsp, "chmod").mockRejectedValue(new Error("EPERM"));
        const warn = vi
          .spyOn(globalThis.console, "warn")
          .mockImplementation(() => {});
        await ensureReferenceDir(dir, true, true);
        expect(warn).not.toHaveBeenCalled();
        await ensureReferenceDir(dir, true);
        expect(warn).toHaveBeenCalledTimes(1);
      });

      test("reports a changed schema without reading or writing the reference", async () => {
        expect.assertions(3);
        vol.fromJSON({ [`${dir}/${SCHEMA_REF}`]: "schema" });
        vi.spyOn(fsp, "lstat").mockResolvedValue(stats({ uid: uid + 1 }));
        const write = vi.spyOn(fsp, "writeFile");
        const read = vi.spyOn(fsp, "readFile");
        const changed = await checkSchemaChanges(
          new GraphQLSchema({}),
          dir,
          CompareMethod.DIFF as DiffMethodName,
          { isDefaultTmpDir: true },
        );
        expect(changed).toBe(true);
        expect(write).not.toHaveBeenCalled();
        expect(read).not.toHaveBeenCalled();
      });

      test("does not update the reference in an unsafe folder", async () => {
        expect.assertions(2);
        vi.spyOn(fsp, "lstat").mockResolvedValue(stats({ uid: uid + 1 }));
        const write = vi.spyOn(fsp, "writeFile");
        await updateSchemaReference(
          new GraphQLSchema({}),
          dir,
          CompareMethod.HASH as DiffMethodName,
          { isDefaultTmpDir: true },
        );
        expect(write).not.toHaveBeenCalled();
        expect(vol.existsSync(`${dir}/${SCHEMA_HASH_FILE}`)).toBe(false);
      });

      test("does not check an explicit folder when checking changes", async () => {
        expect.assertions(1);
        const lstat = vi.spyOn(fsp, "lstat");
        await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );
        expect(lstat).not.toHaveBeenCalled();
      });
    });

    describe("schema reference print", () => {
      const base = `type Query { a: A b: B } type A { x: Int } type B { y: Int }`;

      test("a change of applied directive changes the hash", () => {
        expect.assertions(1);

        const plain = buildSchema(`directive @tag on OBJECT\n${base}`);
        const tagged = buildSchema(
          `directive @tag on OBJECT\n${base.replace("type A", "type A @tag")}`,
        );

        expect(getSchemaHash(tagged)).not.toBe(getSchemaHash(plain));
      });

      test("reordering fields changes the hash, as pages follow definition order", () => {
        expect.assertions(1);

        const reordered = base.replace(
          "type Query { a: A b: B }",
          "type Query { b: B a: A }",
        );

        expect(getSchemaHash(buildSchema(reordered))).not.toBe(
          getSchemaHash(buildSchema(base)),
        );
      });
    });

    describe("checkSchemaChanges()", () => {
      test("never writes the reference, even when it is missing", async () => {
        expect.assertions(3);

        const schema = buildSchema(`type Query { a: Int }`);
        const hash = await checkSchemaChanges(
          schema,
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );
        vi.spyOn(graphqlLoad, "loadSchema").mockResolvedValue(schema);
        const diff = await checkSchemaChanges(
          schema,
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(hash).toBe(true);
        expect(diff).toBe(true);
        expect(vol.readdirSync("/output")).toHaveLength(0);
      });

      test("stays changed until the reference is updated", async () => {
        expect.assertions(3);

        const schema = buildSchema(`type Query { a: Int }`);
        const method = CompareMethod.HASH as DiffMethodName;

        expect(await checkSchemaChanges(schema, "/output", method)).toBe(true);
        await updateSchemaReference(schema, "/output", method);
        expect(await checkSchemaChanges(schema, "/output", method)).toBe(false);

        const next = buildSchema(`type Query { a: Int b: Int }`);
        expect(await checkSchemaChanges(next, "/output", method)).toBe(true);
      });

      test("returns true if no valid comparison method is selected", async () => {
        expect.assertions(1);

        const check: boolean = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          "FOOBAR" as DiffMethodName,
        );

        expect(check).toBeTruthy();
      });

      test("returns true if CompareMethod.HASH comparison differs", async () => {
        expect.assertions(1);

        vol.fromJSON({
          [`${"/output"}/${SCHEMA_HASH_FILE}`]: "",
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

        vol.fromJSON({
          [`${"/output"}/${SCHEMA_HASH_FILE}`]: getSchemaHash(
            new GraphQLSchema({}),
          ),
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

    describe("mapChangeToSchemaChange()", () => {
      test("maps a breaking change", () => {
        expect.assertions(1);

        const change: Change = {
          message: "Field 'a' was removed",
          type: "FIELD_REMOVED",
          path: "Query.a",
          meta: {},
          criticality: { level: inspector.CriticalityLevel.Breaking },
        };

        expect(mapChangeToSchemaChange(change)).toEqual({
          type: "FIELD_REMOVED",
          message: "Field 'a' was removed",
          path: "Query.a",
          criticality: { level: "BREAKING" },
        });
      });

      test("maps a dangerous change", () => {
        expect.assertions(1);

        const change: Change = {
          message: "Field 'a' changed type",
          type: "FIELD_TYPE_CHANGED",
          path: "Query.a",
          meta: {},
          criticality: { level: inspector.CriticalityLevel.Dangerous },
        };

        expect(mapChangeToSchemaChange(change)).toEqual({
          type: "FIELD_TYPE_CHANGED",
          message: "Field 'a' changed type",
          path: "Query.a",
          criticality: { level: "DANGEROUS" },
        });
      });

      test("maps a non-breaking change to SAFE", () => {
        expect.assertions(1);

        const change: Change = {
          message: "Field 'b' was added",
          type: "FIELD_ADDED",
          path: "Query.b",
          meta: {},
          criticality: { level: inspector.CriticalityLevel.NonBreaking },
        };

        expect(mapChangeToSchemaChange(change)).toEqual({
          type: "FIELD_ADDED",
          message: "Field 'b' was added",
          path: "Query.b",
          criticality: { level: "SAFE" },
        });
      });

      test("maps a change without a path", () => {
        expect.assertions(1);

        const change: Change = {
          message: "Type 'User' was removed",
          type: "TYPE_REMOVED",
          meta: {},
          criticality: { level: inspector.CriticalityLevel.Breaking },
        };

        expect(mapChangeToSchemaChange(change)).toEqual({
          type: "TYPE_REMOVED",
          message: "Type 'User' was removed",
          criticality: { level: "BREAKING" },
        });
      });

      // L3: an unrecognized criticality level maps to UNKNOWN, not SAFE.
      test("maps an unrecognized criticality level to UNKNOWN", () => {
        expect.assertions(1);

        const change: Change = {
          message: "Something changed",
          type: "FIELD_ADDED",
          path: "Query.b",
          meta: {},
          criticality: {
            level: "SOME_FUTURE_LEVEL" as inspector.CriticalityLevel,
          },
        };

        expect(mapChangeToSchemaChange(change)).toEqual({
          type: "FIELD_ADDED",
          message: "Something changed",
          path: "Query.b",
          criticality: { level: "UNKNOWN" },
        });
      });

      // L3: the criticality reason is carried over when present.
      test("maps the criticality reason when present", () => {
        expect.assertions(1);

        const change: Change = {
          message: "Field 'a' was removed",
          type: "FIELD_REMOVED",
          path: "Query.a",
          meta: {},
          criticality: {
            level: inspector.CriticalityLevel.Breaking,
            reason: "Field 'a' is still in use",
          },
        };

        expect(mapChangeToSchemaChange(change)).toEqual({
          type: "FIELD_REMOVED",
          message: "Field 'a' was removed",
          path: "Query.a",
          criticality: {
            level: "BREAKING",
            reason: "Field 'a' is still in use",
          },
        });
      });

      test("omits the criticality reason when absent", () => {
        expect.assertions(1);

        const change: Change = {
          message: "Field 'a' was removed",
          type: "FIELD_REMOVED",
          path: "Query.a",
          meta: {},
          criticality: { level: inspector.CriticalityLevel.Breaking },
        };

        const mapped = mapChangeToSchemaChange(change);
        expect(mapped.criticality).not.toHaveProperty("reason");
      });
    });

    describe("compareSchemas()", () => {
      test("returns the mapped changes between two schemas", async () => {
        expect.assertions(2);

        const oldSchema = buildSchema(`type Query { a: Int }`);
        const newSchema = buildSchema(`type Query { a: Int b: Int }`);
        const changes: Change[] = [
          {
            message: "Field 'b' was added",
            type: "FIELD_ADDED",
            path: "Query.b",
            meta: {},
            criticality: { level: inspector.CriticalityLevel.NonBreaking },
          },
        ];
        const diffSpy = vi
          .spyOn(inspector, "diff")
          .mockResolvedValueOnce(changes);

        const result = await compareSchemas(oldSchema, newSchema);

        expect(diffSpy).toHaveBeenCalledWith(oldSchema, newSchema);
        expect(result).toEqual([
          {
            type: "FIELD_ADDED",
            message: "Field 'b' was added",
            path: "Query.b",
            criticality: { level: "SAFE" },
          },
        ]);
      });

      test("returns an empty list when the schemas are identical", async () => {
        expect.assertions(1);

        vi.spyOn(inspector, "diff").mockResolvedValueOnce([]);

        const schema = buildSchema(`type Query { a: Int }`);
        const result = await compareSchemas(schema, schema);

        expect(result).toEqual([]);
      });
    });

    describe("getSchemaChanges()", () => {
      test("returns undefined when the method does not store a schema reference", async () => {
        expect.assertions(1);

        const result = await getSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH,
        );

        expect(result).toBeUndefined();
      });

      test("returns undefined when no schema reference exists", async () => {
        expect.assertions(1);

        const result = await getSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.DIFF,
        );

        expect(result).toBeUndefined();
      });

      test("returns the mapped changes when a reference exists", async () => {
        expect.assertions(1);

        vi.spyOn(graphqlLoad, "loadSchema").mockResolvedValueOnce(
          new GraphQLSchema({}),
        );
        vi.spyOn(inspector, "diff").mockResolvedValueOnce([
          {
            message: "Field 'a' was removed",
            type: "FIELD_REMOVED",
            path: "Query.a",
            meta: {},
            criticality: { level: inspector.CriticalityLevel.Breaking },
          },
        ]);
        vol.fromJSON({
          [`${"/output"}/${SCHEMA_REF}`]: "schema",
        });

        const result = await getSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.DIFF,
        );

        expect(result).toEqual([
          {
            type: "FIELD_REMOVED",
            message: "Field 'a' was removed",
            path: "Query.a",
            criticality: { level: "BREAKING" },
          },
        ]);
      });

      test("returns an empty list when the reference is identical", async () => {
        expect.assertions(1);

        vi.spyOn(graphqlLoad, "loadSchema").mockResolvedValueOnce(
          new GraphQLSchema({}),
        );
        vi.spyOn(inspector, "diff").mockResolvedValueOnce([]);
        vol.fromJSON({
          [`${"/output"}/${SCHEMA_REF}`]: "schema",
        });

        const result = await getSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.DIFF,
        );

        expect(result).toEqual([]);
      });
    });

    describe("M3: SCHEMA-HASH reference read fail-open", () => {
      test("returns true (changed) when the hash file cannot be read", async () => {
        expect.assertions(2);

        vol.fromJSON({
          [`/output/${SCHEMA_HASH_FILE}`]: "somehash",
        });
        vi.spyOn(fsp, "readFile").mockRejectedValueOnce(
          new Error("EACCES: permission denied"),
        );
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        const result = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );

        expect(result).toBe(true);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("could not be loaded"),
        );
      });
    });

    describe("L13b: poisoned reference fail-open", () => {
      test("SCHEMA-DIFF: an unloadable stored reference reports changed and warns, instead of crashing", async () => {
        expect.assertions(2);

        // A reference printed from a schema with applied directives but no
        // directive definitions is unloadable: loadSchema throws "Unknown
        // directive". Without the guard, that poisoned reference would crash
        // every subsequent run.
        vol.fromJSON({
          [`/output/${SCHEMA_REF}`]: "type Query { a: Int @tag }",
        });
        vi.spyOn(graphqlLoad, "loadSchema").mockRejectedValueOnce(
          new Error("Unknown directive @tag"),
        );
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        const result = await checkSchemaChanges(
          buildSchema("type Query { a: Int }"),
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(result).toBe(true);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("could not be loaded"),
        );
      });

      test("SCHEMA-DIFF: getSchemaChanges fails open to undefined on an unloadable reference", async () => {
        expect.assertions(2);

        vol.fromJSON({
          [`/output/${SCHEMA_REF}`]: "type Query { a: Int @tag }",
        });
        vi.spyOn(graphqlLoad, "loadSchema").mockRejectedValueOnce(
          new Error("Unknown directive @tag"),
        );
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        const result = await getSchemaChanges(
          buildSchema("type Query { a: Int }"),
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(result).toBeUndefined();
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("could not be loaded"),
        );
      });

      test("SCHEMA-DIFF: an unloadable reference warns once across getSchemaChanges and checkSchemaChanges", async () => {
        expect.assertions(3);

        vol.fromJSON({
          [`/output/${SCHEMA_REF}`]: "type Query { a: Int @tag }",
        });
        vi.spyOn(graphqlLoad, "loadSchema").mockRejectedValue(
          new Error("Unknown directive @tag"),
        );
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        const schema = buildSchema("type Query { a: Int }");

        const changes = await getSchemaChanges(
          schema,
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );
        const changed = await checkSchemaChanges(
          schema,
          "/output",
          CompareMethod.DIFF as DiffMethodName,
        );

        expect(changes).toBeUndefined();
        expect(changed).toBe(true);
        expect(warnSpy).toHaveBeenCalledTimes(1);
      });

      test("SCHEMA-HASH: an unreadable stored hash reports changed and warns, instead of crashing", async () => {
        expect.assertions(2);

        // The hash reference path exists but is not a readable file (here: a
        // directory), so reading it fails: fail open toward regeneration,
        // same as the M3 read-error case.
        vol.fromJSON({
          [`/output/${SCHEMA_HASH_FILE}`]: null,
        });
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        const result = await checkSchemaChanges(
          new GraphQLSchema({}),
          "/output",
          CompareMethod.HASH as DiffMethodName,
        );

        expect(result).toBe(true);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("could not be loaded"),
        );
      });
    });
  });
});

describe("deprecated 1.2.0 exports", () => {
  beforeEach(() => {
    vol.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("ensureSafeDir returns 'safe' for a folder that is not the default one", async () => {
    expect.assertions(1);
    await expect(ensureSafeDir("/custom/dir")).resolves.toBe("safe");
  });

  test("ensureSafeDir returns 'unsafe' when the default folder cannot be checked", async () => {
    expect.assertions(1);
    vi.spyOn(fsp, "mkdir").mockRejectedValue(new Error("EACCES"));
    await expect(ensureSafeDir("/cache/a/b", true, true)).resolves.toBe(
      "unsafe",
    );
  });

  test("writeReferenceAtomically writes the file content", async () => {
    expect.assertions(1);
    await writeReferenceAtomically("/ref/schema.graphql", "content");
    expect(vol.readFileSync("/ref/schema.graphql", "utf8")).toBe("content");
  });
});
