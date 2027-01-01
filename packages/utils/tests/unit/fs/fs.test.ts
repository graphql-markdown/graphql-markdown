import { vol } from "memfs";

// `vi.mock` is hoisted above the imports below, so `node:fs/promises` is
// already replaced by the memfs-backed manual mock by the time
// `../../../src/fs/fs` is evaluated.
// The factory runs in an ESM context: it cannot close over outer bindings
// (hence no reference to `vol` above) and cannot use CJS `require`, so the
// manual mock is pulled in with a dynamic `import()`. `memfs` exports a single
// shared `vol`, so the instance seeded in `beforeEach` is the one the mock
// serves.
vi.mock("node:fs/promises", async () => {
  const memfsPromises = (await import("../../__mocks__/node:fs/promises"))
    .default;
  return { ...memfsPromises, default: memfsPromises };
});

import * as fsp from "node:fs/promises";

import {
  ensureDir,
  fileExists,
  fsOutputAdapter,
  isUpwardRelative,
  saveFile,
  writeFileAtomically,
} from "../../../src/fs/fs";

describe("fs", () => {
  beforeEach(() => {
    vol.fromJSON({
      "/testFolder": null,
      "/testFolder/testFile": "just a test",
      "/testFolder2": null,
      "/testFolder2/testFile": "just a test",
      "/output": null,
    });
  });

  afterEach(() => {
    vol.reset();
    vi.restoreAllMocks();
  });

  describe("fileExists()", () => {
    test.each([
      {
        type: "file",
        path: "/testFolder/testFile",
        expected: true,
        desc: "exists",
      },
      { type: "folder", path: "/testFolder", expected: true, desc: "exists" },
      {
        type: "file",
        path: "/testFolder/missingFile",
        expected: false,
        desc: "not exists",
      },
      {
        type: "folder",
        path: "/missingFolder",
        expected: false,
        desc: "not exists",
      },
    ])(
      "return $expected if $type '$path' $desc",
      async ({ path, expected }) => {
        expect.assertions(1);

        await expect(fileExists(path)).resolves.toBe(expected);
      },
    );
  });

  describe("ensureDir()", () => {
    test.each([
      { path: "/testFolder", exists: true, desc: "not created if present" },
      {
        path: "/testNewFolder",
        exists: false,
        desc: "created if not present",
      },
    ])("folder is $desc", async ({ path, exists }) => {
      expect.assertions(2);

      await expect(fileExists(path)).resolves.toBe(exists);

      await ensureDir(path);

      await expect(fileExists(path)).resolves.toBeTruthy();
    });

    test("folder is always empty if forceEmpty is true", async () => {
      expect.assertions(4);

      const folder = "/testFolder2";
      const file = `${folder}/testFile`;
      await expect(fileExists(file)).resolves.toBeTruthy();

      await ensureDir(folder, { forceEmpty: true });

      await expect(fileExists(folder)).resolves.toBeTruthy(); // folder should exist
      await expect(fileExists(file)).resolves.toBeFalsy(); // folder should be empty
      await expect(fileExists("/testFolder/testFile")).resolves.toBeTruthy(); // other folders should be untouched
    });

    test.each([[undefined], [null], [{ forceEmpty: false }], [{}]])(
      "folder is left unchanged if forceEmpty is %s",
      async (options) => {
        expect.assertions(2);

        const folder = "/testFolder2";
        const file = `${folder}/testFile`;
        await expect(fileExists(file)).resolves.toBeTruthy();

        await ensureDir(folder, options);

        await expect(fileExists(file)).resolves.toBeTruthy();
      },
    );
  });

  describe("saveFile()", () => {
    test("create file and folders", async () => {
      expect.assertions(1);

      await saveFile("/foo/bar/test/foobar.test", "foobar file for test");

      expect(vol.toJSON("/foo/bar/test/foobar.test")).toMatchInlineSnapshot(`
        {
          "/foo/bar/test/foobar.test": "foobar file for test",
        }
      `);
    });

    test("run prettify function if valid", async () => {
      expect.assertions(1);

      await saveFile(
        "/foo/bar/test/prettify.test",
        "foobar file for test",
        async () => {
          return "prettify hello";
        },
      );

      expect(vol.toJSON("/foo/bar/test/prettify.test")).toMatchInlineSnapshot(`
        {
          "/foo/bar/test/prettify.test": "prettify hello",
        }
      `);
    });
  });

  describe("fsOutputAdapter", () => {
    test("writeFile() persists content, creating parent folders", async () => {
      expect.assertions(1);

      await fsOutputAdapter.writeFile("/foo/bar/adapter.md", "adapter content");

      expect(vol.toJSON("/foo/bar/adapter.md")).toMatchInlineSnapshot(`
        {
          "/foo/bar/adapter.md": "adapter content",
        }
      `);
    });

    test("writeFile() overwrites an existing entry", async () => {
      expect.assertions(1);

      await fsOutputAdapter.writeFile("/testFolder/testFile", "replaced");

      expect(vol.toJSON("/testFolder/testFile")).toMatchInlineSnapshot(`
        {
          "/testFolder/testFile": "replaced",
        }
      `);
    });

    test("ensureDir() creates a missing folder", async () => {
      expect.assertions(2);

      expect(await fileExists("/adapterFolder")).toBe(false);
      await fsOutputAdapter.ensureDir!("/adapterFolder");

      expect(await fileExists("/adapterFolder")).toBe(true);
    });

    test("ensureDir() empties an existing folder when forceEmpty is set", async () => {
      expect.assertions(1);

      await fsOutputAdapter.ensureDir!("/testFolder", { forceEmpty: true });

      expect(await fileExists("/testFolder/testFile")).toBe(false);
    });

    test("readFile() returns the content of an existing entry", async () => {
      expect.assertions(1);

      expect(await fsOutputAdapter.readFile("/testFolder/testFile")).toBe(
        "just a test",
      );
    });

    test("removeFile() deletes an existing entry", async () => {
      expect.assertions(2);

      await fsOutputAdapter.removeFile!("/testFolder/testFile");

      expect(
        await fsOutputAdapter.readFile("/testFolder/testFile"),
      ).toBeUndefined();
      expect(await fileExists("/testFolder")).toBeTruthy();
    });

    test("removeFile() resolves when there is no entry", async () => {
      expect.assertions(1);

      await expect(
        fsOutputAdapter.removeFile!("/testFolder/missing"),
      ).resolves.toBeUndefined();
    });

    test("removeFile() propagates an error that is not a missing entry", async () => {
      expect.assertions(1);

      await expect(
        fsOutputAdapter.removeFile!("/testFolder"),
      ).rejects.toThrow();
    });

    test("readFile() returns undefined when there is no entry", async () => {
      expect.assertions(1);

      expect(
        await fsOutputAdapter.readFile("/testFolder/missing"),
      ).toBeUndefined();
    });

    test("readFile() propagates an error that is not a missing entry", async () => {
      expect.assertions(1);

      // a directory is readable as a path but not as a file: the adapter must
      // not swallow that the way it swallows a missing entry
      await expect(fsOutputAdapter.readFile("/testFolder")).rejects.toThrow();
    });

    test("readFile() reads back what writeFile() persisted", async () => {
      expect.assertions(1);

      await fsOutputAdapter.writeFile("/roundtrip/page.md", "# Page");

      expect(await fsOutputAdapter.readFile("/roundtrip/page.md")).toBe(
        "# Page",
      );
    });
  });

  describe("writeFileAtomically()", () => {
    test("writes through a temporary file renamed into place", async () => {
      expect.assertions(4);
      const rename = vi.spyOn(fsp, "rename");
      await writeFileAtomically("/output/ref", "content");
      expect(vol.readFileSync("/output/ref", "utf8")).toBe("content");
      const tmpPath = String(rename.mock.calls[0]?.[0]);
      // The tmp file name carries a random suffix to avoid collisions.
      expect(tmpPath).toMatch(
        new RegExp(`^/output/ref\\.${process.pid}\\.[0-9a-f]{12}\\.tmp$`),
      );
      expect(rename.mock.calls[0]?.[1]).toBe("/output/ref");
      expect(vol.existsSync(tmpPath)).toBe(false);
    });

    test("replaces a symlink instead of following it", async () => {
      expect.assertions(2);
      vol.fromJSON({ "/elsewhere": "victim" });
      vol.symlinkSync("/elsewhere", "/output/ref");
      await writeFileAtomically("/output/ref", "content");
      expect(vol.readFileSync("/elsewhere", "utf8")).toBe("victim");
      expect(vol.readFileSync("/output/ref", "utf8")).toBe("content");
    });

    test("removes the temporary file when the rename fails", async () => {
      expect.assertions(2);
      vi.spyOn(fsp, "rename").mockRejectedValue(new Error("boom"));
      await expect(
        writeFileAtomically("/output/ref", "content"),
      ).rejects.toThrow("boom");
      const leftovers = vol.readdirSync("/output").filter((name) => {
        return name.endsWith(".tmp");
      });
      expect(leftovers).toHaveLength(0);
    });
  });
});

describe("isUpwardRelative", () => {
  test.each([
    ["..", true],
    ["../a", true],
    ["..\\a", true],
    ["..config", false],
    ["a/..", false],
    ["", false],
  ])("%j -> %s", (rel, expected) => {
    expect(isUpwardRelative(rel)).toBe(expected);
  });
});
