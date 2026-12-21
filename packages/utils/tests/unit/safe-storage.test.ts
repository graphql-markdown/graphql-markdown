import { vol } from "memfs";

// `vi.mock` is hoisted above the imports below: `node:fs/promises` is replaced
// by the memfs-backed manual mock before `../../src/safe-storage` is evaluated.
vi.mock("node:fs/promises", async () => {
  const mockedFsPromises = await import("../__mocks__/node:fs/promises");
  return mockedFsPromises.default;
});

import * as fsp from "node:fs/promises";

import { ensureSafeDir, writeFileAtomically } from "../../src/safe-storage";

describe("safe-storage", () => {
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
      const chmod = vi.spyOn(fsp, "chmod").mockImplementation(async (path) => {
        loose.delete(String(path));
      });
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        return stats(loose.has(String(path)) ? { mode: 0o40775 } : {});
      });
      await expect(ensureSafeDir(dir, true)).resolves.toBe("tightened");
      expect(chmod).toHaveBeenCalledWith("/cache/graphql-markdown-1", 0o700);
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
        "/cache",
        "/cache/graphql-markdown-1",
        "/cache/graphql-markdown-1/diff",
        dir,
      ]);
    });

    test("refuses when chmod throws", async () => {
      expect.assertions(1);
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        if (String(path) === "/cache") {
          return stats();
        }
        return stats({ mode: 0o40775 });
      });
      vi.spyOn(fsp, "chmod").mockRejectedValue(new Error("EPERM"));
      await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
    });

    test("refuses when the folder is still loose after chmod", async () => {
      expect.assertions(1);
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        if (String(path) === "/cache") {
          return stats();
        }
        return stats({ mode: 0o40775 });
      });
      vi.spyOn(fsp, "chmod").mockResolvedValue(undefined);
      await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
    });

    test("rejects a foreign-owned fallback root", async () => {
      expect.assertions(1);
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        return stats(
          String(path) === "/cache/graphql-markdown-1" ? { uid: uid + 1 } : {},
        );
      });
      await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
    });

    // M2: the cache root (outermost level) is validated.
    test("rejects when the cache root is a symlink", async () => {
      expect.assertions(1);
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        return stats(
          String(path) === "/cache"
            ? {
                isSymbolicLink: () => {
                  return true;
                },
              }
            : {},
        );
      });
      await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
    });

    test("rejects a world-writable cache root without the sticky bit", async () => {
      expect.assertions(2);
      const chmod = vi.spyOn(fsp, "chmod");
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        // 0o40777: world-writable, no sticky bit.
        return stats(String(path) === "/cache" ? { mode: 0o40777 } : {});
      });
      await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
      // The cache root is shared infrastructure: never chmod it.
      expect(chmod).not.toHaveBeenCalled();
    });

    test("accepts a world-writable cache root with the sticky bit", async () => {
      expect.assertions(1);
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        // 0o41777: world-writable with the sticky bit, like the OS temp folder.
        return stats(String(path) === "/cache" ? { mode: 0o41777 } : {});
      });
      await expect(ensureSafeDir(dir, true)).resolves.toBe("safe");
    });

    // M2: skip chmod when the folder is swapped for a symlink between
    // lstat and chmod (TOCTOU defense-in-depth).
    test("skips chmod when the folder becomes a symlink before chmod", async () => {
      expect.assertions(2);
      const chmod = vi.spyOn(fsp, "chmod");
      let lstatCalls = 0;
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        if (String(path) === "/cache") {
          return stats();
        }
        lstatCalls += 1;
        // First lstat: loose directory. Second lstat (pre-chmod): symlink.
        return stats(
          lstatCalls === 1
            ? { mode: 0o40775 }
            : {
                isSymbolicLink: () => {
                  return true;
                },
              },
        );
      });
      await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
      expect(chmod).not.toHaveBeenCalled();
    });

    // L1: a single-segment relative dir resolves into the cwd; nothing is
    // tightened because the hierarchy is not the tool's own.
    test("does not chmod for a single-segment relative dir", async () => {
      expect.assertions(2);
      const chmod = vi.spyOn(fsp, "chmod");
      let calls = 0;
      vi.spyOn(fsp, "lstat").mockImplementation(async () => {
        calls += 1;
        // Cache root (first call) is safe; inner levels are loose.
        return stats(calls === 1 ? {} : { mode: 0o40775 });
      });
      const result = await ensureSafeDir("output", true);
      // Loose inner levels are reported as unsafe, not tightened.
      expect(result).toBe("unsafe");
      expect(chmod).not.toHaveBeenCalled();
    });

    test("resolves a relative dir to an absolute path before inspecting", async () => {
      expect.assertions(1);
      const lstat = vi.spyOn(fsp, "lstat").mockResolvedValue(stats());
      await ensureSafeDir("output", true);
      const paths = lstat.mock.calls.map(([path]) => {
        return String(path);
      });
      // Every inspected path is absolute (no bare "." or relative segments).
      expect(
        paths.every((path) => {
          return path.startsWith("/");
        }),
      ).toBe(true);
    });

    test("rejects when the folder cannot be inspected", async () => {
      expect.assertions(1);
      vi.spyOn(fsp, "lstat").mockRejectedValue(new Error("EACCES"));
      await expect(ensureSafeDir(dir, true)).resolves.toBe("unsafe");
    });

    // Deeper paths below the tool-owned base (e.g. the changelog's extra
    // "changelog" level) must anchor the hierarchy on graphql-markdown[-uid],
    // so the real cache root is checked and every inner level gets the
    // strict rules.
    describe("deeper paths below the tool-owned base", () => {
      const deepDir = "/cache/graphql-markdown-1/diff/abc/changelog";

      test("inspects every level from the real cache root inwards", async () => {
        expect.assertions(2);
        const lstat = vi.spyOn(fsp, "lstat").mockResolvedValue(stats());
        await expect(ensureSafeDir(deepDir, true)).resolves.toBe("safe");
        expect(
          lstat.mock.calls.map(([path]) => {
            return String(path);
          }),
        ).toEqual([
          "/cache",
          "/cache/graphql-markdown-1",
          "/cache/graphql-markdown-1/diff",
          "/cache/graphql-markdown-1/diff/abc",
          deepDir,
        ]);
      });

      test("validates the real cache root of a deeper path", async () => {
        expect.assertions(3);
        const chmod = vi.spyOn(fsp, "chmod");
        const lstat = vi
          .spyOn(fsp, "lstat")
          .mockImplementation(async (path) => {
            // 0o40777: world-writable, no sticky bit.
            return stats(String(path) === "/cache" ? { mode: 0o40777 } : {});
          });
        await expect(ensureSafeDir(deepDir, true)).resolves.toBe("unsafe");
        // The real cache root is checked...
        expect(
          lstat.mock.calls.some(([path]) => {
            return String(path) === "/cache";
          }),
        ).toBe(true);
        // ...and, as shared infrastructure, never chmod it.
        expect(chmod).not.toHaveBeenCalled();
      });

      test("tightens a loose level at any depth of a deeper path", async () => {
        expect.assertions(2);
        // Seed the volume: the unionfs mkdir does not create a readable
        // directory tree, and a "tightened" outcome reads the folder.
        vol.fromJSON({ [`${deepDir}/keep.txt`]: "other" });
        const loose = new Set([deepDir]);
        const chmod = vi
          .spyOn(fsp, "chmod")
          .mockImplementation(async (path) => {
            loose.delete(String(path));
          });
        vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
          return stats(loose.has(String(path)) ? { mode: 0o40775 } : {});
        });
        await expect(ensureSafeDir(deepDir, true)).resolves.toBe("tightened");
        expect(chmod).toHaveBeenCalledWith(deepDir, 0o700);
      });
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

  describe("ensureSafeDir() options", () => {
    const uid = process.getuid?.() ?? 0;
    const dir = "/cache/graphql-markdown-1/diff/abc";
    const dirStats = (over: Record<string, unknown> = {}) => {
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

    test("calls onUnsafe with the reason when the folder is unsafe", async () => {
      expect.assertions(2);
      vi.spyOn(fsp, "lstat").mockResolvedValue(dirStats({ uid: uid + 1 }));
      const onUnsafe = vi.fn();
      await expect(ensureSafeDir(dir, true, { onUnsafe })).resolves.toBe(
        "unsafe",
      );
      expect(onUnsafe).toHaveBeenCalledWith(
        '"graphql-markdown-1": it is owned by another user',
      );
    });

    test("does not call onUnsafe for a safe folder", async () => {
      expect.assertions(1);
      vi.spyOn(fsp, "lstat").mockResolvedValue(dirStats());
      const onUnsafe = vi.fn();
      await ensureSafeDir(dir, true, { onUnsafe });
      expect(onUnsafe).not.toHaveBeenCalled();
    });

    test("deletes the reference files and leftovers of a tightened folder", async () => {
      expect.assertions(4);
      vol.fromJSON({
        [`${dir}/ref.a`]: "planted",
        [`${dir}/ref.a.1.tmp`]: "planted",
        [`${dir}/keep.txt`]: "other",
      });
      const loose = dirStats({ mode: 0o40775 });
      vi.spyOn(fsp, "lstat").mockImplementation(async (path) => {
        return String(path) === dir && !vi.mocked(fsp.chmod).mock.calls.length
          ? loose
          : dirStats();
      });
      vi.spyOn(fsp, "chmod").mockResolvedValue();
      const result = await ensureSafeDir(dir, true, {
        referenceFiles: ["ref.a"],
      });
      expect(result).toBe("tightened");
      expect(vol.existsSync(`${dir}/ref.a`)).toBe(false);
      expect(vol.existsSync(`${dir}/ref.a.1.tmp`)).toBe(false);
      expect(vol.existsSync(`${dir}/keep.txt`)).toBe(true);
    });
  });
});
