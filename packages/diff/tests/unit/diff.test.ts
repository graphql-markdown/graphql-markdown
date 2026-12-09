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
  CompareMethod,
  getSchemaHash,
  printSchemaReference,
  ensureSafeDir,
  writeReferenceAtomically,
  SCHEMA_HASH_FILE,
  SCHEMA_REF,
  updateSchemaReference,
} from "../../src/index";

const NO_SAVE = { saveMissingReference: false } as const;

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

      test("accepts a private folder owned by the user", async () => {
        expect.assertions(1);
        vi.spyOn(fsp, "lstat").mockResolvedValue(stats());
        await expect(ensureSafeDir(dir, true)).resolves.toBe("safe");
      });

      test("never checks an explicit folder", async () => {
        expect.assertions(2);
        const lstat = vi.spyOn(fsp, "lstat");
        await expect(ensureSafeDir(dir, false)).resolves.toBe("safe");
        expect(lstat).not.toHaveBeenCalled();
      });

      test.each([
        [
          "a symlink",
          {
            isSymbolicLink: () => {
              return true;
            },
          },
        ],
        [
          "not a directory",
          {
            isDirectory: () => {
              return false;
            },
          },
        ],
        ["a foreign owner", { uid: uid + 1 }],
      ])("rejects %s", async (_name, over) => {
        expect.assertions(1);
        vi.spyOn(fsp, "lstat").mockResolvedValue(stats(over));
        await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
      });

      test("tightens an owned group-writable parent and accepts it", async () => {
        expect.assertions(2);
        vol.fromJSON({ [`${dir}/keep.txt`]: "other" });
        const loose = new Set(["/cache/graphql-markdown-1"]);
        const chmod = vi
          .spyOn(fsp, "chmod")
          .mockImplementation(async (path) => {
            loose.delete(String(path));
          });
        vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
          return stats(loose.has(String(path)) ? { mode: 0o40775 } : {});
        });
        await expect(ensureSafeDir(dir, true)).resolves.toBe("tightened");
        expect(chmod).toHaveBeenCalledWith("/cache/graphql-markdown-1", 0o700);
      });

      test("reads and writes the reference after tightening", async () => {
        expect.assertions(2);
        vol.fromJSON({ [`${dir}/${SCHEMA_HASH_FILE}`]: "old" });
        let loose = true;
        vi.spyOn(fsp, "chmod").mockImplementation(async () => {
          loose = false;
        });
        vi.spyOn(fsp, "lstat").mockImplementation(async () => {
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

      test("inspects the outermost folder first", async () => {
        expect.assertions(1);
        const lstat = vi.spyOn(fsp, "lstat").mockResolvedValue(stats());
        await ensureSafeDir(dir, true);
        expect(
          lstat.mock.calls.map(([path]) => {
            return String(path);
          }),
        ).toEqual([
          "/cache/graphql-markdown-1",
          "/cache/graphql-markdown-1/diff",
          dir,
        ]);
      });

      test("does not trust the reference of a tightened folder, then trusts it next run", async () => {
        expect.assertions(4);
        vol.fromJSON({ [`${dir}/${SCHEMA_HASH_FILE}`]: "planted" });
        let loose = true;
        vi.spyOn(fsp, "chmod").mockImplementation(async () => {
          loose = false;
        });
        vi.spyOn(fsp, "lstat").mockImplementation(async () => {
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
        vi.spyOn(fsp, "lstat").mockImplementation(async () => {
          return stats(loose ? { mode: 0o40775 } : {});
        });
        await expect(ensureSafeDir(dir, true)).resolves.toBe("tightened");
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
        vi.spyOn(fsp, "lstat").mockImplementation(async () => {
          return stats(calls++ === 0 ? { mode: 0o40775 } : {});
        });
        vi.spyOn(fsp, "unlink").mockRejectedValue(
          Object.assign(new Error("EACCES"), { code: "EACCES" }),
        );
        await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
      });

      test("logs the warning unless quiet", async () => {
        expect.assertions(2);
        vi.spyOn(fsp, "lstat").mockResolvedValue(stats({ mode: 0o40775 }));
        vi.spyOn(fsp, "chmod").mockRejectedValue(new Error("EPERM"));
        const warn = vi
          .spyOn(globalThis.console, "warn")
          .mockImplementation(() => {});
        await ensureSafeDir(dir, true, true);
        expect(warn).not.toHaveBeenCalled();
        await ensureSafeDir(dir, true);
        expect(warn).toHaveBeenCalledTimes(1);
      });

      test("refuses when chmod throws", async () => {
        expect.assertions(1);
        vi.spyOn(fsp, "lstat").mockResolvedValue(stats({ mode: 0o40775 }));
        vi.spyOn(fsp, "chmod").mockRejectedValue(new Error("EPERM"));
        await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
      });

      test("refuses when the folder is still loose after chmod", async () => {
        expect.assertions(1);
        vi.spyOn(fsp, "lstat").mockResolvedValue(stats({ mode: 0o40775 }));
        vi.spyOn(fsp, "chmod").mockResolvedValue(undefined);
        await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
      });

      test("rejects a foreign-owned fallback root", async () => {
        expect.assertions(1);
        vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
          return stats(
            String(path) === "/cache/graphql-markdown-1"
              ? { uid: uid + 1 }
              : {},
          );
        });
        await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
      });

      test("rejects when the folder cannot be inspected", async () => {
        expect.assertions(1);
        vi.spyOn(fsp, "lstat").mockRejectedValue(new Error("EACCES"));
        await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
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

    describe("writeReferenceAtomically()", () => {
      test("writes through a temporary file renamed into place", async () => {
        expect.assertions(3);
        const rename = vi.spyOn(fsp, "rename");
        await writeReferenceAtomically("/output/ref", "content");
        expect(vol.readFileSync("/output/ref", "utf8")).toBe("content");
        expect(rename).toHaveBeenCalledWith(
          `/output/ref.${process.pid}.tmp`,
          "/output/ref",
        );
        expect(vol.existsSync(`/output/ref.${process.pid}.tmp`)).toBe(false);
      });

      test("replaces a symlink instead of following it", async () => {
        expect.assertions(2);
        vol.fromJSON({ "/elsewhere": "victim" });
        vol.symlinkSync("/elsewhere", "/output/ref");
        await writeReferenceAtomically("/output/ref", "content");
        expect(vol.readFileSync("/elsewhere", "utf8")).toBe("victim");
        expect(vol.readFileSync("/output/ref", "utf8")).toBe("content");
      });

      test("removes the temporary file when the rename fails", async () => {
        expect.assertions(2);
        vi.spyOn(fsp, "rename").mockRejectedValue(new Error("boom"));
        await expect(
          writeReferenceAtomically("/output/ref", "content"),
        ).rejects.toThrow("boom");
        expect(vol.existsSync(`/output/ref.${process.pid}.tmp`)).toBe(false);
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
      test("saves a missing reference and warns once when options are omitted", async () => {
        expect.assertions(4);

        vi.resetModules();
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const mod = await import("../../src/index");
        const schema = buildSchema(`type Query { a: Int }`);
        const method = mod.CompareMethod.HASH as DiffMethodName;

        expect(await mod.checkSchemaChanges(schema, "/output", method)).toBe(
          true,
        );
        expect(await mod.checkSchemaChanges(schema, "/output", method)).toBe(
          false,
        );
        expect(vol.readdirSync("/output")).toStrictEqual([
          mod.SCHEMA_HASH_FILE,
        ]);
        expect(
          warn.mock.calls.filter((call) => {
            return String(call[0]).includes(
              mod.SAVE_MISSING_REFERENCE_DEPRECATION,
            );
          }),
        ).toHaveLength(1);
      });

      test("does not save nor warn when saveMissingReference is false", async () => {
        expect.assertions(2);

        vi.resetModules();
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const mod = await import("../../src/index");

        await mod.checkSchemaChanges(
          buildSchema(`type Query { a: Int }`),
          "/output",
          mod.CompareMethod.HASH as DiffMethodName,
          { saveMissingReference: false },
        );

        expect(vol.readdirSync("/output")).toHaveLength(0);
        expect(warn).not.toHaveBeenCalled();
      });

      test("never writes the reference, even when it is missing", async () => {
        expect.assertions(3);

        const schema = buildSchema(`type Query { a: Int }`);
        const hash = await checkSchemaChanges(
          schema,
          "/output",
          CompareMethod.HASH as DiffMethodName,
          NO_SAVE,
        );
        vi.spyOn(graphqlLoad, "loadSchema").mockResolvedValue(schema);
        const diff = await checkSchemaChanges(
          schema,
          "/output",
          CompareMethod.DIFF as DiffMethodName,
          NO_SAVE,
        );

        expect(hash).toBe(true);
        expect(diff).toBe(true);
        expect(vol.readdirSync("/output")).toHaveLength(0);
      });

      test("stays changed until the reference is updated", async () => {
        expect.assertions(3);

        const schema = buildSchema(`type Query { a: Int }`);
        const method = CompareMethod.HASH as DiffMethodName;

        expect(
          await checkSchemaChanges(schema, "/output", method, NO_SAVE),
        ).toBe(true);
        await updateSchemaReference(schema, "/output", method);
        expect(
          await checkSchemaChanges(schema, "/output", method, NO_SAVE),
        ).toBe(false);

        const next = buildSchema(`type Query { a: Int b: Int }`);
        expect(await checkSchemaChanges(next, "/output", method, NO_SAVE)).toBe(
          true,
        );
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
  });
});
