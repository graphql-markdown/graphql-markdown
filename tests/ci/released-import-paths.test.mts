import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, test } from "vitest";

import {
  expandPattern,
  isMissingTarget,
  listExportPaths,
  mergePaths,
} from "../../packages/tooling-config/scripts/released-import-paths.mts";

describe("isMissingTarget()", () => {
  const dir = mkdtempSync(join(tmpdir(), "missing-target-"));
  mkdirSync(join(dir, "dist"));
  writeFileSync(join(dir, "dist", "index.d.ts"), "");
  writeFileSync(join(dir, "dist", "foo-a.d.ts"), "");

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("a target without * must exist", () => {
    expect(isMissingTarget(dir, "./dist/index.d.ts")).toBe(false);
    expect(isMissingTarget(dir, "./dist/gone.d.ts")).toBe(true);
  });

  test("a target with * is found when its prefix has a dash", () => {
    expect(isMissingTarget(dir, "./dist/foo-*.d.ts")).toBe(false);
  });

  test("a target with * matching no file is missing", () => {
    expect(isMissingTarget(dir, "./dist/bar-*.d.ts")).toBe(true);
  });

  test("a target with several * throws", () => {
    expect(() => {
      return isMissingTarget(dir, "./dist/*/*.d.ts");
    }).toThrow("Unsupported target");
  });
});

describe("listExportPaths() conditions", () => {
  test("never picks the types condition, even when it comes first", () => {
    const exports = {
      "./*": { types: "./dist/*.d.ts", import: "./dist/*.js" },
    };
    expect(listExportPaths(exports, ["dist/a.d.ts"])).toEqual([]);
    expect(listExportPaths(exports, ["dist/a.js"])).toEqual(["./a"]);
  });
});

describe("listExportPaths() pattern order", () => {
  test("a longer pattern with the same prefix wins, as in Node", () => {
    const exports = {
      "./a/*": { default: "./dist/*" },
      "./a/*.js": { default: "./dist/*.js" },
    };
    expect(listExportPaths(exports, ["dist/x.js"])).toEqual(["./a/x.js"]);
  });
});

describe("expandPattern() with several stars", () => {
  test.each([
    ["a key", "./a/*/*", "./dist/*.js"],
    ["a target", "./*", "./dist/*/*.js"],
  ])("throws on several * in %s", (_label, key, target) => {
    expect(() => {
      return expandPattern(key, target, ["dist/a/b.js"]);
    }).toThrow("Unsupported pattern");
  });
});

describe("expandPattern()", () => {
  test("lists one path per file that the target matches", () => {
    const files = ["dist/index.js", "dist/diff/index.js", "dist/index.d.ts"];
    expect(expandPattern("./*", "./dist/*.js", files)).toEqual([
      "./index",
      "./diff/index",
    ]);
  });

  test("keeps the key prefix and suffix", () => {
    expect(
      expandPattern("./formats/*.json", "./dist/formats/*.json", [
        "dist/formats/a.json",
        "dist/other/b.json",
      ]),
    ).toEqual(["./formats/a.json"]);
  });

  test("records the pattern itself when the target has no *", () => {
    expect(expandPattern("./*", "./dist/index.js", ["dist/index.js"])).toEqual([
      "./*",
    ]);
  });
});

describe("listExportPaths()", () => {
  test("keeps plain keys and expands patterns in the same map", () => {
    const exports = {
      ".": { default: "./dist/index.js" },
      "./*": { default: "./dist/*.js" },
      "./package.json": "./package.json",
    };
    expect(
      listExportPaths(exports, ["dist/index.js", "dist/config.js"]),
    ).toEqual([".", "./index", "./config", "./package.json"]);
  });

  test("prefers the default condition, not types", () => {
    const exports = {
      "./*": { types: "./dist/*.d.ts", default: "./dist/*.js" },
    };
    expect(listExportPaths(exports, ["dist/a.d.ts", "dist/a.js"])).toEqual([
      "./a",
    ]);
  });
});

describe("listExportPaths() null keys and unsupported forms", () => {
  const files = ["dist/a.js", "dist/internal/b.js", "dist/c.js"];

  test("a null key hides its own path and the paths it covers", () => {
    const exports = {
      ".": { default: "./dist/a.js" },
      "./*": { default: "./dist/*.js" },
      "./internal/*": null,
      "./c": null,
    };
    expect(listExportPaths(exports, files)).toEqual([".", "./a"]);
  });

  test("a null pattern does not hide a more specific key", () => {
    const exports = {
      "./*": { default: "./dist/*.js" },
      "./internal/*": null,
      "./internal/ok": { default: "./dist/a.js" },
    };
    expect(
      listExportPaths(exports, ["dist/a.js", "dist/internal/ok.js"]),
    ).toEqual(["./a", "./internal/ok"]);
  });

  test.each([
    ["a string", "./dist/index.js"],
    ["an array", ["./dist/index.js"]],
    ["top-level conditions", { import: "./dist/index.js" }],
  ])("throws on %s", (_label, exports) => {
    expect(() => {
      return listExportPaths(exports, files);
    }).toThrow("Unsupported exports form");
  });
});

describe("mergePaths()", () => {
  test("keeps recorded paths that are no longer listed, sorted once", () => {
    expect(mergePaths(["./b", "."], [".", "./a"])).toEqual([".", "./a", "./b"]);
  });
});
