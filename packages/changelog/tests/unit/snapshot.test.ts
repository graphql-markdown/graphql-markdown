import { createHash } from "node:crypto";
import type { BigIntStats } from "node:fs";
import type * as FsPromises from "node:fs/promises";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  open,
  symlink,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  truncate,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  buildSchema,
  GraphQLObjectType,
  GraphQLSchema,
  GraphQLString,
} from "graphql";

import type { DiffModule } from "@graphql-markdown/types";
import type * as Utils from "@graphql-markdown/utils";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return {
    ...actual,
    lstat: vi.fn(actual.lstat),
    open: vi.fn(actual.open),
    readdir: vi.fn(actual.readdir),
    writeFile: vi.fn(actual.writeFile),
  };
});

vi.mock("@graphql-markdown/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof Utils>();
  return {
    ...actual,
    writeFileAtomically: vi.fn(actual.writeFileAtomically),
  };
});

vi.mock("@graphql-markdown/logger", () => {
  return {
    log: vi.fn(),
    LogLevel: {
      debug: "debug",
      error: "error",
      info: "info",
      log: "log",
      success: "success",
      warn: "warn",
    },
  };
});

import { log } from "@graphql-markdown/logger";
import { writeFileAtomically } from "@graphql-markdown/utils";

import {
  MAX_SNAPSHOT_FILE_BYTES,
  MAX_SNAPSHOT_SKIPPED_BYTES,
  MAX_SNAPSHOT_TOTAL_BYTES,
  readSnapshotEntries,
  updateSnapshot,
} from "../../src/snapshot/source";
import * as loaderModule from "../../src/schema/loader";
import { resolveSnapshotDir } from "../../src/snapshot/dir";

const logMock = vi.mocked(log);

/** Length of the hash part of a snapshot file name. */
const HASH_LENGTH = 12;

/** Timeout of the tests handling large data, slow on a loaded machine. */
const LARGE_DATA_TIMEOUT_MS = 30_000;

/** Content which is not JSON and must never be shown. */
const SECRET = "s3cr3t";

const change = {
  type: "FIELD_ADDED",
  message: "Object field 'Query.a' was added",
  criticality: { level: "SAFE" },
};

const entryFile = (overrides: Record<string, unknown> = {}) => {
  return JSON.stringify({
    date: "2026-01-02T03:04:05.000Z",
    sdl: "type Query { a: Int }\n",
    changes: [change],
    ...overrides,
  });
};

describe("snapshot", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "changelog-snapshot-"));
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  describe("readSnapshotEntries", () => {
    test("returns no entries without warning for a missing directory", async () => {
      expect(await readSnapshotEntries(join(dir, "missing"))).toEqual([]);
      expect(logMock).not.toHaveBeenCalled();
    });

    test("strips the .json extension only once, at the end of the name", async () => {
      await writeFile(join(dir, "a.json-b.json"), entryFile());
      const [entry] = await readSnapshotEntries(dir);
      expect(entry).toEqual({
        ref: "a.json-b",
        date: "2026-01-02T03:04:05.000Z",
        label: "2026-01-02",
        changes: [change],
      });
    });

    test("ignores files that are not .json without warning", async () => {
      await writeFile(join(dir, "notes.txt"), "text");
      await writeFile(join(dir, "a.json.bak"), "{}");
      await writeFile(join(dir, "b.json"), entryFile());
      const entries = await readSnapshotEntries(dir);
      expect(entries).toHaveLength(1);
      expect(logMock).not.toHaveBeenCalled();
    });

    test.each([
      ["null", "null", "unexpected entry shape"],
      ["an array", "[]", "unexpected entry shape"],
      ["a number", "1", "unexpected entry shape"],
      [
        "a numeric date",
        entryFile({ date: 20_260_102 }),
        "unexpected entry shape",
      ],
      [
        "a free-text date",
        entryFile({ date: "yesterday" }),
        "unexpected entry shape",
      ],
      [
        "a missing sdl",
        entryFile({ sdl: undefined }),
        "unexpected entry shape",
      ],
      ["a numeric sdl", entryFile({ sdl: 1 }), "unexpected entry shape"],
      [
        "non-array changes",
        entryFile({ changes: {} }),
        "unexpected entry shape",
      ],
      [
        "a malformed change",
        entryFile({ changes: [{}] }),
        "unexpected entry shape",
      ],
    ])("skips an entry with %s", async (_name, content, reason) => {
      await writeFile(join(dir, "bad.json"), content);
      await writeFile(join(dir, "good.json"), entryFile());
      const entries = await readSnapshotEntries(dir);
      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toEqual(["good"]);
      expect(logMock).toHaveBeenCalledWith(
        `The snapshot entry "bad.json" could not be read (${reason}). It is skipped.`,
        "warn",
      );
    });

    test("never logs the content of a file which is not JSON", async () => {
      await writeFile(join(dir, "bad.json"), SECRET);
      await readSnapshotEntries(dir);
      expect(logMock).toHaveBeenCalledWith(
        'The snapshot entry "bad.json" could not be read (invalid JSON). It is skipped.',
        "warn",
      );
      expect(JSON.stringify(logMock.mock.calls)).not.toContain(SECRET);
    });

    test("never quotes the content of an unusable baseline", async () => {
      await writeFile(
        join(dir, "2026-01-02T03-04-05.000Z-0123456789ab.json"),
        SECRET,
      );
      const error = await updateSnapshot(
        buildSchema("type Query { a: Int }"),
        dir,
      ).catch((reason: unknown) => {
        return reason as Error;
      });
      expect(error).toHaveProperty(
        "message",
        expect.stringContaining("(invalid JSON)"),
      );
      expect(error).not.toHaveProperty(
        "message",
        expect.stringContaining(SECRET),
      );
    });

    test("keeps only the known properties of a change", async () => {
      const known = {
        ...change,
        path: "Query.a",
        category: "added",
        changePath: { kind: "member", type: "Query", member: "a" },
        criticality: { level: "SAFE", reason: "why" },
      };
      await writeFile(
        join(dir, "a.json"),
        entryFile({
          changes: [
            {
              ...known,
              junk: [[]],
              changePath: { ...known.changePath, junk: [[]] },
              criticality: { ...known.criticality, junk: [[]] },
            },
          ],
        }),
      );
      const [entry] = await readSnapshotEntries(dir);
      expect(entry.changes).toStrictEqual([known]);
    });

    test("accepts a date-only entry date", async () => {
      await writeFile(join(dir, "a.json"), entryFile({ date: "2026-05-06" }));
      const [entry] = await readSnapshotEntries(dir);
      expect(entry.label).toBe("2026-05-06");
    });

    test("orders by date, newest first, whatever the file names", async () => {
      await writeFile(join(dir, "a.json"), entryFile({ date: "2026-03-01" }));
      await writeFile(join(dir, "b.json"), entryFile({ date: "2026-01-01" }));
      await writeFile(join(dir, "c.json"), entryFile({ date: "2026-02-01" }));
      const entries = await readSnapshotEntries(dir);
      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toEqual(["a", "c", "b"]);
    });

    test("breaks date ties by ascending file name", async () => {
      await writeFile(join(dir, "a-x.json"), entryFile());
      await writeFile(join(dir, "a-y.json"), entryFile());
      await writeFile(join(dir, "a-z.json"), entryFile());
      const entries = await readSnapshotEntries(dir);
      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toEqual(["a-x", "a-y", "a-z"]);
    });

    test("logs the truncation only when the cap is exceeded", async () => {
      await writeFile(join(dir, "a.json"), entryFile());
      await writeFile(join(dir, "b.json"), entryFile());
      await readSnapshotEntries(dir, 2);
      expect(logMock).not.toHaveBeenCalled();
      await readSnapshotEntries(dir, 1);
      expect(logMock).toHaveBeenCalledWith(
        "The changelog history is truncated to the newest 1 entries.",
        "info",
      );
    });
  });

  describe("snapshot read limits", () => {
    test("skips an entry file larger than the cap with a warning", async () => {
      await writeFile(join(dir, "a.json"), entryFile());
      await writeFile(join(dir, "b.json"), "");
      await truncate(join(dir, "b.json"), MAX_SNAPSHOT_FILE_BYTES + 1);
      const entries = await readSnapshotEntries(dir);
      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toEqual(["a"]);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining('"b.json" could not be read'),
        "warn",
      );
    });

    test.each([
      ["grows", -1],
      ["shrinks", 1],
    ])("skips an entry file that %s while read", async (_name, offset) => {
      const content = entryFile();
      await writeFile(join(dir, "a.json"), content);
      const actual =
        await vi.importActual<typeof FsPromises>("node:fs/promises");
      vi.mocked(open).mockImplementationOnce(async (...args) => {
        const handle = await actual.open(...args);
        const { dev, ino } = await handle.stat({ bigint: true });
        // Report the size the file had before it changed.
        vi.spyOn(handle, "stat").mockResolvedValue({
          dev,
          ino,
          size: BigInt(content.length + offset),
        } as BigIntStats);
        return handle;
      });
      expect(await readSnapshotEntries(dir)).toEqual([]);
      expect(logMock).toHaveBeenCalledWith(
        'The snapshot entry "a.json" could not be read (file changed while being read). It is skipped.',
        "warn",
      );
    });

    test(
      "reads an entry of exactly the size limit",
      async () => {
        await writeFile(
          join(dir, "a.json"),
          entryFile().padEnd(MAX_SNAPSHOT_FILE_BYTES, " "),
        );
        expect(await readSnapshotEntries(dir)).toHaveLength(1);
      },
      LARGE_DATA_TIMEOUT_MS,
    );

    const sixtyMebibytes = 60 * 1_048_576;

    /** Writes files that are read, then skipped because they do not parse. */
    const writeUnparseable = async (names: string[]) => {
      for (const name of names) {
        await writeFile(join(dir, `${name}.json`), "");
        await truncate(join(dir, `${name}.json`), sixtyMebibytes);
      }
    };

    const refs = async () => {
      return (await readSnapshotEntries(dir)).map((entry) => {
        return entry.ref;
      });
    };

    test(
      "stops at the total read limit, keeping the newest entries",
      async () => {
        const large = entryFile().padEnd(sixtyMebibytes, " ");
        for (const name of ["a", "b", "c", "d", "e"]) {
          await writeFile(join(dir, `${name}.json`), large);
        }
        expect(await refs()).toEqual(["b", "c", "d", "e"]);
        expect(logMock).toHaveBeenCalledWith(
          `The changelog history is truncated to the newest 4 entries: reading older ones would exceed the ${MAX_SNAPSHOT_TOTAL_BYTES} bytes read limit.`,
          "info",
        );
      },
      LARGE_DATA_TIMEOUT_MS,
    );

    test(
      "does not count skipped files toward the total read limit",
      async () => {
        await writeFile(
          join(dir, "a.json"),
          entryFile().padEnd(sixtyMebibytes, " "),
        );
        await writeUnparseable(["b", "c", "d", "e"]);
        expect(await refs()).toEqual(["a"]);
      },
      LARGE_DATA_TIMEOUT_MS,
    );

    test(
      "stops once too many bytes of files were skipped",
      async () => {
        await writeFile(join(dir, "a.json"), entryFile());
        await writeUnparseable(["b", "c", "d", "e", "f"]);
        expect(await refs()).toEqual([]);
        expect(logMock).toHaveBeenCalledWith(
          `The changelog history is truncated to the newest 0 entries: more than ${MAX_SNAPSHOT_SKIPPED_BYTES} bytes of unreadable files were skipped.`,
          "info",
        );
      },
      LARGE_DATA_TIMEOUT_MS,
    );

    test("reads a whole entry returned a few bytes at a time", async () => {
      await writeFile(join(dir, "a.json"), entryFile());
      const actual =
        await vi.importActual<typeof FsPromises>("node:fs/promises");
      vi.mocked(open).mockImplementationOnce(async (...args) => {
        const handle = await actual.open(...args);
        const read = handle.read.bind(handle);
        vi.spyOn(handle, "read").mockImplementation((async (
          buffer: Buffer,
          offset: number,
          length: number,
          position: number,
        ) => {
          return read(buffer, offset, Math.min(length, 10), position);
        }) as never);
        return handle;
      });
      const [entry] = await readSnapshotEntries(dir);
      expect(entry.changes).toEqual([change]);
    });

    describe("file identity", () => {
      const INODE = 42n;
      /** A volume serial number wider than 32 bits, as `lstat` gives it. */
      const WIDE_DEVICE = 0x1234_5678_9abc_def0n;
      /** Its lower 32 bits, as `fstat` gives it on some Node.js versions. */
      const TRUNCATED_DEVICE = 0x9abc_def0n;

      const mockIdentities = async (openedInode: bigint): Promise<void> => {
        const content = entryFile();
        await writeFile(join(dir, "a.json"), content);
        const actual =
          await vi.importActual<typeof FsPromises>("node:fs/promises");
        vi.mocked(lstat).mockResolvedValueOnce({
          dev: WIDE_DEVICE,
          ino: INODE,
          isFile: () => {
            return true;
          },
          isSymbolicLink: () => {
            return false;
          },
        } as BigIntStats);
        vi.mocked(open).mockImplementationOnce(async (...args) => {
          const handle = await actual.open(...args);
          vi.spyOn(handle, "stat").mockResolvedValue({
            dev: TRUNCATED_DEVICE,
            ino: openedInode,
            size: BigInt(content.length),
          } as BigIntStats);
          return handle;
        });
      };

      test("reads a file whose device number is truncated once open", async () => {
        await mockIdentities(INODE);
        expect(await refs()).toEqual(["a"]);
        expect(logMock).not.toHaveBeenCalled();
      });

      test("still rejects another file of the same device", async () => {
        await mockIdentities(INODE + 1n);
        expect(await refs()).toEqual([]);
        expect(logMock).toHaveBeenCalledWith(
          'The snapshot entry "a.json" could not be read (file changed while being read). It is skipped.',
          "warn",
        );
      });
    });

    test("skips an entry that is a symlink to a non-regular file", async () => {
      await writeFile(join(dir, "a.json"), entryFile());
      await mkdir(join(dir, "target-dir"));
      await symlink(join(dir, "target-dir"), join(dir, "b.json"));
      const entries = await readSnapshotEntries(dir);
      expect(
        entries.map((entry) => {
          return entry.ref;
        }),
      ).toEqual(["a"]);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining('"b.json" could not be read'),
        "warn",
      );
    });

    describe("symbolic links", () => {
      let outside: string;

      beforeEach(async () => {
        outside = await mkdtemp(join(tmpdir(), "changelog-outside-"));
        await writeFile(join(outside, "secret"), SECRET);
      });

      afterEach(async () => {
        await rm(outside, { recursive: true, force: true });
      });

      test.each([
        [
          "a file outside the folder",
          () => {
            return join(outside, "secret");
          },
        ],
        [
          "a valid entry of the folder",
          () => {
            return join(dir, "a.json");
          },
        ],
        [
          "nothing",
          () => {
            return join(dir, "nowhere");
          },
        ],
      ])("skips a link to %s without opening it", async (_name, target) => {
        await writeFile(join(dir, "a.json"), entryFile());
        await symlink(target(), join(dir, "b.json"));
        expect(await refs()).toEqual(["a"]);
        expect(logMock).toHaveBeenCalledWith(
          'The snapshot entry "b.json" could not be read (symbolic link). It is skipped.',
          "warn",
        );
        expect(open).not.toHaveBeenCalledWith(
          join(dir, "b.json"),
          expect.anything(),
        );
        expect(JSON.stringify(logMock.mock.calls)).not.toContain(SECRET);
      });

      test("does not count a link as an entry left unread", async () => {
        await writeFile(join(dir, "b.json"), entryFile());
        await symlink(join(dir, "b.json"), join(dir, "a.json"));
        await readSnapshotEntries(dir, 1);
        expect(logMock).not.toHaveBeenCalled();
      });

      test("never uses a link as the baseline of an update", async () => {
        const name = "2026-01-02T03-04-05.000Z-0123456789ab.json";
        await writeFile(join(outside, "entry"), entryFile());
        await symlink(join(outside, "entry"), join(dir, name));
        await expect(
          updateSnapshot(buildSchema("type Query { a: Int }"), dir),
        ).rejects.toThrow(
          /\(symbolic link\).*Nothing was written\. Replace the link with a copy of the file, or delete it so that the next update compares with the entry before it\.$/,
        );
        await expect(readdir(dir)).resolves.toEqual([name]);
      });

      test.each([
        [
          "a link",
          async (file: string) => {
            await rm(file);
            await symlink(join(outside, "entry"), file);
          },
        ],
        [
          "another file",
          async (file: string) => {
            await copyFile(join(outside, "entry"), `${file}.new`);
            await rename(`${file}.new`, file);
          },
        ],
      ])(
        "reads nothing of %s taking the place of the entry before the open",
        async (_name, replace) => {
          const file = join(dir, "a.json");
          await writeFile(file, entryFile());
          // Valid, so that only the guard keeps it out.
          await writeFile(join(outside, "entry"), entryFile());
          const actual =
            await vi.importActual<typeof FsPromises>("node:fs/promises");
          vi.mocked(open).mockImplementationOnce(async (...args) => {
            await replace(file);
            return actual.open(...args);
          });
          // A link fails the open itself where `O_NOFOLLOW` exists, which
          // leaves the history unknown.
          const entries = await readSnapshotEntries(dir).catch(() => {
            return [];
          });
          expect(entries).toEqual([]);
          expect(logMock).toHaveBeenCalledWith(
            expect.stringContaining('"a.json" could not be read'),
            "warn",
          );
        },
      );
    });

    test("does not parse files beyond the cap to detect truncation", async () => {
      await writeFile(join(dir, "a.json"), "not json");
      await writeFile(join(dir, "b.json"), entryFile());
      await readSnapshotEntries(dir, 1);
      expect(logMock).toHaveBeenCalledWith(
        "The changelog history is truncated to the newest 1 entries.",
        "info",
      );
      expect(logMock).not.toHaveBeenCalledWith(
        expect.stringContaining('"a.json"'),
        "warn",
      );
    });
  });

  describe("updateSnapshot", () => {
    const schema = buildSchema("type Query { a: Int }");

    test(
      "round-trips a schema larger than 1 MiB",
      async () => {
        // About 1.2 MiB of SDL, more than the former 1 MiB read limit.
        const description = "x".repeat(1_200_000);
        const large = (fields: string) => {
          return buildSchema(`"""${description}""" type Query { ${fields} }`);
        };
        await updateSnapshot(large("a: Int"), dir);

        const unchanged = await updateSnapshot(large("a: Int"), dir);
        expect(unchanged.changes).toEqual([]);
        expect(await readdir(dir)).toHaveLength(1);

        const changed = await updateSnapshot(large("a: Int b: Int"), dir);
        expect(changed.initial).toBeUndefined();
        expect(
          changed.changes.map((entry) => {
            return entry.message;
          }),
        ).toEqual([expect.stringContaining("'Query.b'")]);
        expect(await readSnapshotEntries(dir)).toHaveLength(2);
      },
      LARGE_DATA_TIMEOUT_MS,
    );

    test("reloads a schema without types", async () => {
      await updateSnapshot(new GraphQLSchema({}), dir);
      expect(
        (await updateSnapshot(new GraphQLSchema({}), dir)).changes,
      ).toEqual([]);
      expect(await readdir(dir)).toHaveLength(1);
    });

    test("reloads a schema that applies undefined directives", async () => {
      const applied = { directives: { auth: { role: "x" } } };
      const programmatic = new GraphQLSchema({
        query: new GraphQLObjectType({
          name: "Query",
          fields: { a: { type: GraphQLString, extensions: applied } },
        }),
      });
      await updateSnapshot(programmatic, dir);
      expect((await updateSnapshot(programmatic, dir)).changes).toEqual([]);
      expect(await readdir(dir)).toHaveLength(1);
    });

    test.each([
      ["a null category", { category: null }],
      ["a null changePath", { changePath: null }],
      ["an unknown category", { category: "renamed" }],
      ["no criticality", { criticality: undefined }],
      ["a member path without member", { changePath: { kind: "member" } }],
    ])(
      "writes nothing when the diff module reports %s",
      async (_name, invalid) => {
        const diffModule = {
          compareSchemas: async () => {
            return [{ ...change, ...invalid }];
          },
        } as unknown as DiffModule;
        for (let run = 0; run < 2; run++) {
          await expect(updateSnapshot(schema, dir, diffModule)).rejects.toThrow(
            /diff module \(`changelog\.diff`\).*change 1.*Nothing was written/,
          );
        }
        expect(await readdir(dir)).toEqual([]);
      },
      // The nested value is slow to serialize on a loaded machine.
      LARGE_DATA_TIMEOUT_MS,
    );

    test.each([
      ["undefined", undefined],
      ["an object", {}],
    ])(
      "writes nothing when the diff module returns %s",
      async (_name, result) => {
        const diffModule = {
          compareSchemas: async () => {
            return result;
          },
        } as unknown as DiffModule;
        await expect(updateSnapshot(schema, dir, diffModule)).rejects.toThrow(
          /diff module \(`changelog\.diff`\).*not a list.*Nothing was written/,
        );
        expect(await readdir(dir)).toEqual([]);
      },
    );

    const circular: Record<string, unknown> = {};
    circular.self = circular;

    // Deep enough to overflow the larger stack of a test worker.
    let nested: unknown[] = [];
    for (let depth = 0; depth < 100_000; depth++) {
      nested = [nested];
    }

    const throwing = (error: Error) => {
      return {
        toJSON: () => {
          throw error;
        },
      };
    };

    test.each([
      ["a circular value", circular],
      ["a BigInt", 1n],
      ["a throwing toJSON", throwing(new Error("boom"))],
      ["a value nested too deeply", nested],
    ])(
      "writes nothing when the diff module reports %s",
      async (_name, value) => {
        const diffModule = {
          compareSchemas: async () => {
            return [{ ...change, extra: value }];
          },
        } as unknown as DiffModule;
        await expect(updateSnapshot(schema, dir, diffModule)).rejects.toThrow(
          /diff module \(`changelog\.diff`\).*cannot be written as JSON.*Nothing was written/s,
        );
        expect(await readdir(dir)).toEqual([]);
      },
    );

    test("reports an entry too long for a string as over the size limit", async () => {
      const diffModule = {
        compareSchemas: async () => {
          return [
            {
              ...change,
              extra: throwing(new RangeError("Invalid string length")),
            },
          ];
        },
      } as unknown as DiffModule;
      await expect(updateSnapshot(schema, dir, diffModule)).rejects.toThrow(
        /far over the 67108864 bytes limit.*Nothing was written/,
      );
      expect(await readdir(dir)).toEqual([]);
    });

    test("skips a broken hand-named only file and records the whole schema", async () => {
      await writeFile(join(dir, "old.json"), "{ nope");
      const entry = await updateSnapshot(schema, dir);
      expect(entry.initial).toBe(true);
      expect(entry.changes.length).toBeGreaterThan(0);
      expect(logMock).toHaveBeenCalledWith(
        expect.stringContaining('"old.json" could not be read'),
        "warn",
      );
      expect(await readdir(dir)).toHaveLength(2);
    });

    test("writes nothing when the SDL cannot be loaded again", async () => {
      const loader = vi
        .spyOn(loaderModule, "loadSchemaFromSdl")
        .mockRejectedValueOnce(new Error('Unknown type: "Nope".'));
      await expect(updateSnapshot(schema, dir)).rejects.toThrow(
        /SDL.*cannot be loaded again \(Unknown type: "Nope"\.\).*Nothing was written/,
      );
      expect(await readdir(dir)).toEqual([]);
      loader.mockRestore();
    });

    test(
      "rejects an entry over the size limit and writes no file",
      async () => {
        const description = "x".repeat(MAX_SNAPSHOT_FILE_BYTES);
        const huge = buildSchema(`"""${description}""" type Query { a: Int }`);
        await expect(updateSnapshot(huge, dir)).rejects.toThrow(
          /would be \d+ bytes \(SDL: \d+ bytes, changes: \d+\), over the 67108864 bytes limit.*Nothing was written.*git changelog source.*SDL file committed/,
        );
        expect(await readdir(dir)).toEqual([]);
      },
      LARGE_DATA_TIMEOUT_MS,
    );

    test(
      "writes and reads back an entry of many changes over 16 MiB",
      async () => {
        const fields = Array.from({ length: 9000 }, (_, index) => {
          return `"""${"x".repeat(1000)}""" f${index}: Int`;
        });
        const many = buildSchema(`type Query { ${fields.join(" ")} }`);
        const written = await updateSnapshot(many, dir);
        const [name] = await readdir(dir);
        expect((await stat(join(dir, name))).size).toBeGreaterThan(16_777_216);
        expect((await updateSnapshot(many, dir)).changes).toEqual([]);
        const [entry] = await readSnapshotEntries(dir);
        expect(entry.changes).toHaveLength(written.changes.length);
      },
      LARGE_DATA_TIMEOUT_MS,
    );

    const older = "2026-01-01T00-00-00.000Z-000000000000.json";
    const newer = "2026-02-01T00-00-00.000Z-000000000000.json";

    test.each([
      ["invalid JSON", "{ nope", undefined],
      ["a wrong shape", "[]", undefined],
      ["over the size limit", "", MAX_SNAPSHOT_FILE_BYTES + 1],
    ])(
      "fails when the newest generated entry is %s",
      async (_name, content, size) => {
        await writeFile(join(dir, older), entryFile());
        await writeFile(join(dir, newer), content);
        if (size !== undefined) {
          await truncate(join(dir, newer), size);
        }
        await expect(updateSnapshot(schema, dir)).rejects.toThrow(
          /"2026-02-01[^"]+\.json" could not be read.*Nothing was written.*version control/,
        );
        expect((await readdir(dir)).toSorted()).toEqual([older, newer]);
      },
    );

    test("prefers a generated entry over a hand-named one", async () => {
      await writeFile(join(dir, older), entryFile());
      await writeFile(
        join(dir, "old.json"),
        entryFile({ sdl: "type Query { z: Int }", date: "2999-01-01" }),
      );
      expect((await updateSnapshot(schema, dir)).changes).toEqual([]);
    });

    test("uses the hand-named entry with the newest date when there is no other", async () => {
      await writeFile(join(dir, "a.json"), entryFile({ date: "2026-05-01" }));
      await writeFile(
        join(dir, "b.json"),
        entryFile({ sdl: "type Query { z: Int }", date: "2026-01-01" }),
      );
      const entry = await updateSnapshot(schema, dir);
      expect(entry).toMatchObject({ ref: "a", changes: [] });
    });

    test.each(["a", "b", "c"])(
      'picks the newest of several hand-named entries when it is "%s"',
      async (newest) => {
        for (const name of ["a", "b", "c"]) {
          await writeFile(
            join(dir, `${name}.json`),
            entryFile(
              name === newest
                ? { date: "2026-05-01" }
                : { date: "2026-01-01", sdl: "type Query { z: Int }" },
            ),
          );
        }
        const entry = await updateSnapshot(schema, dir);
        expect(entry).toMatchObject({ ref: newest, changes: [] });
      },
    );

    test("skips an oversized foreign file", async () => {
      await writeFile(join(dir, older), entryFile());
      await writeFile(join(dir, "introspection.json"), "");
      await truncate(
        join(dir, "introspection.json"),
        MAX_SNAPSHOT_FILE_BYTES + 1,
      );
      expect((await updateSnapshot(schema, dir)).changes).toEqual([]);
    });

    test("rejects when a fresh update lock exists", async () => {
      await writeFile(join(dir, ".update.lock"), "1");
      await expect(updateSnapshot(schema, dir)).rejects.toThrow(
        /another changelog update is running/i,
      );
      expect(await readdir(dir)).toEqual([".update.lock"]);
    });

    test("replaces a stale update lock and releases it", async () => {
      const lock = join(dir, ".update.lock");
      await writeFile(lock, "1");
      const past = new Date(Date.now() - 120_000);
      await utimes(lock, past, past);
      await updateSnapshot(schema, dir);
      expect(await readdir(dir)).not.toContain(".update.lock");
      expect(await readdir(dir)).toHaveLength(1);
    });

    test("leaves exactly one lock holder-free directory after two concurrent stale takeovers", async () => {
      const lock = join(dir, ".update.lock");
      await writeFile(lock, "1");
      const past = new Date(Date.now() - 120_000);
      await utimes(lock, past, past);
      const results = await Promise.allSettled([
        updateSnapshot(schema, dir),
        updateSnapshot(schema, dir),
      ]);
      expect(
        results.filter((result) => {
          return result.status === "fulfilled";
        }).length,
      ).toBeGreaterThanOrEqual(1);
      const names = await readdir(dir);
      expect(names).not.toContain(".update.lock");
      expect(
        names.filter((name) => {
          return name.includes(".stale-");
        }),
      ).toEqual([]);
    });

    test("does not delete a lock that holds another token", async () => {
      const lock = join(dir, ".update.lock");
      const compareSchemas = async () => {
        await writeFile(lock, "someone-else");
        return [];
      };
      await updateSnapshot(schema, dir, { compareSchemas } as never);
      expect(await readFile(lock, "utf8")).toBe("someone-else");
    });

    test("writes a colon-free, hash-suffixed file holding the SDL", async () => {
      const entry = await updateSnapshot(schema, dir);
      const [name] = await readdir(dir);
      expect(name).toMatch(
        new RegExp(
          `^\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}\\.\\d{3}Z-[0-9a-f]{${HASH_LENGTH}}\\.json$`,
        ),
      );
      const stored = JSON.parse(
        await readFile(join(dir, name as string), "utf8"),
      ) as { sdl: string; date: string };
      const hash = createHash("sha256").update(stored.sdl).digest("hex");
      expect(name).toContain(`-${hash.slice(0, HASH_LENGTH)}.json`);
      expect(entry.ref).toBe((name as string).replace(/\.json$/, ""));
      expect(entry.date).toBe(stored.date);
      expect(entry.label).toBe(stored.date.slice(0, 10));
    });

    test("returns the existing entry, without writing, when nothing changed", async () => {
      await writeFile(
        join(dir, "a.json-b.json"),
        entryFile({ sdl: "type Query { a: Int }\n" }),
      );
      const entry = await updateSnapshot(schema, dir);
      expect(entry).toEqual({
        ref: "a.json-b",
        date: "2026-01-02T03:04:05.000Z",
        label: "2026-01-02",
        changes: [],
      });
      expect(await readdir(dir)).toEqual(["a.json-b.json"]);
    });

    test("marks only the first entry as initial", async () => {
      const first = await updateSnapshot(schema, dir);
      expect(first.initial).toBe(true);
      expect((await readSnapshotEntries(dir))[0]?.initial).toBe(true);
      const second = await updateSnapshot(
        buildSchema("type Query { z: Int }"),
        dir,
      );
      expect(second.initial).toBeUndefined();
    });

    test("fails and writes nothing for an unloadable SDL", async () => {
      await writeFile(
        join(dir, "old.json"),
        entryFile({ sdl: "type Query {" }),
      );
      await expect(updateSnapshot(schema, dir)).rejects.toThrow(
        /^The newest snapshot entry "old\.json" could not be loaded \([\s\S]+\).*Nothing was written/,
      );
      expect(await readdir(dir)).toEqual(["old.json"]);
    });
  });
});

describe("updateSnapshot() with a directory check", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "changelog-late-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test("writes nothing through a link made by the diff module", async () => {
    const project = join(root, "project");
    const outside = join(root, "outside");
    const folder = join(project, ".graphql-markdown");
    await mkdir(project);
    await mkdir(outside);
    const check = async (): Promise<string> => {
      return resolveSnapshotDir({}, project, false);
    };
    const diffModule = {
      // Swaps the folder for a link once the update is running.
      compareSchemas: async () => {
        await rm(folder, { recursive: true, force: true });
        await symlink(outside, folder);
        return [];
      },
    };

    await expect(
      updateSnapshot(
        buildSchema("type Query { a: Int }"),
        await check(),
        diffModule,
        undefined,
        check,
      ),
    ).rejects.toThrow("Replace the link by the real folder");
    await expect(readdir(outside, { recursive: true })).resolves.toStrictEqual(
      [],
    );
  });
});

describe("a snapshot directory which cannot be listed", () => {
  const schema = buildSchema("type Query { a: Int }");
  let root: string;
  let dir: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "changelog-unreadable-"));
    dir = join(root, "changelog");
  });

  afterEach(async () => {
    vi.mocked(readdir).mockReset();
    await rm(root, { recursive: true, force: true });
  });

  /** Makes every listing fail, also when the tests run as root. */
  const denyListing = (): void => {
    vi.mocked(readdir).mockRejectedValue(
      Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }),
    );
  };

  test("has no entries when it is missing", async () => {
    await expect(readSnapshotEntries(dir)).resolves.toStrictEqual([]);
    await expect(updateSnapshot(schema, dir)).resolves.toMatchObject({
      initial: true,
    });
  });

  test("is not read as an empty history without permission", async () => {
    await mkdir(dir);
    denyListing();

    await expect(readSnapshotEntries(dir)).rejects.toMatchObject({
      message: expect.stringMatching(
        /snapshot directory ".*changelog" cannot be read \(permission denied, EACCES\)\. Restore the permissions, or put the folder back/,
      ),
      cause: { code: "EACCES" },
    });
  });

  test("gets no first entry without permission", async () => {
    await mkdir(dir);
    denyListing();

    await expect(updateSnapshot(schema, dir)).rejects.toThrow(
      /cannot be read \(permission denied, EACCES\).*Nothing was written\.$/,
    );
    vi.mocked(readdir).mockReset();
    await expect(stat(join(dir, ".update.lock"))).rejects.toThrow("ENOENT");
  });

  test.each([
    [
      "read",
      async (): Promise<unknown> => {
        return readSnapshotEntries(dir);
      },
    ],
    [
      "updated",
      async (): Promise<unknown> => {
        return updateSnapshot(schema, dir);
      },
    ],
  ])("is not %s when it is a file", async (_action, run) => {
    await writeFile(dir, "");

    await expect(run()).rejects.toThrow(
      "cannot be read (not a folder, ENOTDIR)",
    );
    await expect(readFile(dir, "utf8")).resolves.toBe("");
  });
});

describe("a snapshot directory whose history cannot be opened", () => {
  const schema = buildSchema("type Query { a: Int }");
  let root: string;
  let dir: string;

  /** A filesystem error as Node.js builds it, with the absolute path. */
  const failure = (code?: string): Error => {
    return Object.assign(new Error(`${code}: open '${dir}/x'`), { code });
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "changelog-closed-"));
    dir = join(root, "changelog");
  });

  afterEach(async () => {
    vi.mocked(open).mockReset();
    vi.mocked(readdir).mockReset();
    logMock.mockClear();
    await rm(root, { recursive: true, force: true });
  });

  test.each(["a.json", "2026-01-02T03-04-05.000Z-0123456789ab.json"])(
    "is not empty when %s cannot be opened",
    async (name) => {
      await mkdir(dir);
      await writeFile(join(dir, name), entryFile());
      vi.mocked(open).mockRejectedValue(failure("EACCES"));

      const read = `The snapshot entry "${name}" cannot be read (permission denied, EACCES), and no other entry can be used`;
      await expect(readSnapshotEntries(dir)).rejects.toThrow(read);
      await expect(readSnapshotEntries(dir)).rejects.not.toThrow(
        "Nothing was written.",
      );
      // A generated name is the baseline, reported as such.
      await expect(updateSnapshot(schema, dir)).rejects.toThrow(
        name === "a.json"
          ? /cannot be read .*put them back from version control\. Nothing was written\.$/
          : "Restore the permissions of the file",
      );
      await expect(readdir(dir)).resolves.toStrictEqual([name]);
      expect(JSON.stringify(logMock.mock.calls)).not.toContain(root);
    },
  );

  test("keeps the entries it can open", async () => {
    await mkdir(dir);
    await writeFile(join(dir, "a.json"), entryFile());
    await writeFile(join(dir, "b.json"), entryFile());
    vi.mocked(open).mockRejectedValueOnce(failure("EACCES"));

    await expect(readSnapshotEntries(dir)).resolves.toHaveLength(1);
    expect(logMock).toHaveBeenCalledWith(
      expect.stringContaining("(permission denied, EACCES). It is skipped."),
      "warn",
    );
  });

  test.each(["", "below"])(
    "is not missing behind a broken link %s",
    async (below) => {
      await symlink(join(root, "nowhere"), dir);
      const target = join(dir, below);

      await expect(readSnapshotEntries(target)).rejects.toThrow(
        "cannot be read (missing, or a broken link, ENOENT)",
      );
      await expect(updateSnapshot(schema, target)).rejects.toThrow(
        /cannot be read \(missing, or a broken link, ENOENT\).*Nothing was written\./,
      );
    },
  );

  const advice =
    " Restore the permissions, or put the folder back from version control, with its files.";

  test.each([
    ["EACCES", ` (permission denied, EACCES).${advice}`],
    ["ENOSPC", " (disk full, ENOSPC)."],
    ["EIO", " (EIO)."],
    [undefined, "."],
  ])("advises on the code %s", async (code, end) => {
    vi.mocked(readdir).mockRejectedValue(failure(code));

    await expect(readSnapshotEntries(process.cwd())).rejects.toHaveProperty(
      "message",
      `The snapshot directory "." cannot be read${end}`,
    );
  });

  test("says why the entry cannot be written", async () => {
    vi.mocked(writeFileAtomically).mockRejectedValueOnce(failure("EACCES"));

    const error = await updateSnapshot(schema, dir).catch((e: Error) => {
      return e;
    });

    expect((error as Error).message).toMatch(
      /cannot be written \(permission denied, EACCES\).*Nothing was written\.$/,
    );
    expect((error as Error).message).not.toContain("open '");
    await expect(readdir(dir)).resolves.toStrictEqual([]);
  });

  test.each([
    ["EACCES", "Restore the permissions of the file"],
    ["EIO", "or delete it"],
  ])("advises on a newest entry failing with %s", async (code, advice) => {
    await mkdir(dir);
    await writeFile(
      join(dir, "2026-01-02T03-04-05.000Z-0123456789ab.json"),
      entryFile(),
    );
    vi.mocked(open).mockRejectedValue(failure(code));

    await expect(updateSnapshot(schema, dir)).rejects.toThrow(advice);
  });

  test("says why it cannot be written, without absolute path", async () => {
    await mkdir(dir);
    vi.mocked(writeFile).mockRejectedValueOnce(failure("EACCES"));

    const error = await updateSnapshot(schema, dir).catch((e: Error) => {
      return e;
    });

    expect((error as Error).message).toMatch(
      /cannot be written \(permission denied, EACCES\).*Nothing was written\.$/,
    );
    expect((error as Error).message).not.toContain("open '");
    await expect(readdir(dir)).resolves.toStrictEqual([]);
  });
});
