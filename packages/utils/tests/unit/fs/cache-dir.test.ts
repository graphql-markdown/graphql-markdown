import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  getDefaultDiffDir,
  getOutputDirId,
  resolveCacheDir,
} from "../../../src/fs/cache-dir";

describe("resolveCacheDir", () => {
  test("win32 uses LOCALAPPDATA", () => {
    expect(
      resolveCacheDir("win32", { LOCALAPPDATA: "C:\\Users\\a\\Local" }, "/h"),
    ).toBe("C:\\Users\\a\\Local");
  });

  test("win32 falls back to AppData/Local", () => {
    expect(resolveCacheDir("win32", {}, "/h")).toBe(
      join("/h", "AppData", "Local"),
    );
  });

  test("darwin uses Library/Caches", () => {
    expect(resolveCacheDir("darwin", {}, "/home/a")).toBe(
      join("/home/a", "Library", "Caches"),
    );
  });

  test("linux uses an absolute XDG_CACHE_HOME", () => {
    expect(resolveCacheDir("linux", { XDG_CACHE_HOME: "/x" }, "/h")).toBe("/x");
  });

  test("linux ignores a relative XDG_CACHE_HOME", () => {
    expect(resolveCacheDir("linux", { XDG_CACHE_HOME: "rel" }, "/h")).toBe(
      join("/h", ".cache"),
    );
  });

  test("linux ignores an empty XDG_CACHE_HOME", () => {
    expect(resolveCacheDir("linux", { XDG_CACHE_HOME: "" }, "/h")).toBe(
      join("/h", ".cache"),
    );
  });
});

describe("getOutputDirId", () => {
  test("is stable and 16 hex chars", () => {
    expect(getOutputDirId("./docs")).toMatch(/^[0-9a-f]{16}$/);
    expect(getOutputDirId("./docs")).toBe(getOutputDirId(resolve("docs")));
  });

  test("differs per output folder", () => {
    expect(getOutputDirId("/a")).not.toBe(getOutputDirId("/b"));
  });
});

describe("getDefaultDiffDir", () => {
  test("lives in the user cache folder", () => {
    expect(getDefaultDiffDir("/out", "linux", {}, "/home/a")).toBe(
      join(
        "/home/a",
        ".cache",
        "graphql-markdown",
        "diff",
        getOutputDirId("/out"),
      ),
    );
  });

  test("falls back to the OS temp folder without a home directory", () => {
    const uid = process.getuid?.() ?? "user";
    expect(getDefaultDiffDir("/out", "linux", {}, "")).toBe(
      join(tmpdir(), `graphql-markdown-${uid}`, "diff", getOutputDirId("/out")),
    );
  });

  test("uses the real home directory by default", () => {
    expect(getDefaultDiffDir("/out")).toContain(
      join("graphql-markdown", "diff"),
    );
  });
});
