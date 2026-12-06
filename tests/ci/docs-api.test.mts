import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { spawnMock } = vi.hoisted(() => {
  return { spawnMock: vi.fn() };
});

vi.mock("node:child_process", () => {
  return { spawn: spawnMock };
});

import {
  assertTypeDocSucceeded,
  categoryLabel,
  createCategoryFiles,
  generateTypeDoc,
  isRemovableGeneratedFile,
  removeGeneratedFiles,
  waitForProcess,
} from "../../packages/tooling-config/scripts/docs-api.mjs";

/** Depth passed for the first level of folders below api/, which carry the workspace scope. */
const FIRST_LEVEL = 1;
/** Deep enough to cover nested folders without reaching the recursion cut-off. */
const MAX_DEPTH = 3;

describe("waitForProcess()", () => {
  test("resolves with the exit code and signal", async () => {
    const child = new EventEmitter();
    const result = waitForProcess(child as never);
    child.emit("exit", 0, null);

    await expect(result).resolves.toEqual({
      type: "exit",
      exitCode: 0,
      signal: null,
    });
  });

  test("rejects with the spawn error when the process cannot start", async () => {
    // `events.once("exit")` rejects on an "error" event, so the failure
    // surfaces as a rejection rather than as the `error` result variant.
    const child = new EventEmitter();
    const failure = new Error("ENOENT");
    const result = waitForProcess(child as never);
    child.emit("error", failure);

    await expect(result).rejects.toBe(failure);
  });
});

describe("assertTypeDocSucceeded()", () => {
  test("accepts a clean exit", () => {
    expect(() => {
      assertTypeDocSucceeded({ type: "exit", exitCode: 0, signal: null });
    }).not.toThrow();
  });

  test("reports a spawn error", () => {
    expect(() => {
      assertTypeDocSucceeded({ type: "error", err: new Error("ENOENT") });
    }).toThrow("unable to spawn bun typedoc process: ENOENT");
  });

  test("wraps a non-Error spawn failure", () => {
    expect(() => {
      assertTypeDocSucceeded({ type: "error", err: "boom" });
    }).toThrow("unable to spawn bun typedoc process: boom");
  });

  test("reports termination by signal", () => {
    expect(() => {
      assertTypeDocSucceeded({
        type: "exit",
        exitCode: null,
        signal: "SIGTERM",
      });
    }).toThrow("bun x typedoc terminated by signal SIGTERM");
  });

  test("reports a non-zero exit code", () => {
    expect(() => {
      assertTypeDocSucceeded({ type: "exit", exitCode: 2, signal: null });
    }).toThrow("bun x typedoc exited with non-zero code 2");
  });
});

describe("generateTypeDoc()", () => {
  beforeEach(() => {
    spawnMock.mockReset();
  });

  test("spawns bun with the shared TypeDoc options and resolves on success", async () => {
    const child = new EventEmitter();
    spawnMock.mockReturnValue(child);

    const run = generateTypeDoc();
    child.emit("exit", 0, null);
    await run;

    expect(spawnMock).toHaveBeenCalledWith(
      "bun",
      expect.arrayContaining(["x", "typedoc", "--out", "./api"]),
      { stdio: "inherit" },
    );
  });

  test("rejects when TypeDoc exits with a failure", async () => {
    const child = new EventEmitter();
    spawnMock.mockReturnValue(child);

    const run = generateTypeDoc();
    child.emit("exit", 1, null);

    await expect(run).rejects.toThrow("non-zero code 1");
  });
});

describe("isRemovableGeneratedFile()", () => {
  test.each([
    ["generated.md", 1, true],
    ["modules.md", 2, true],
    ["generated.md", 0, false],
    ["modules.md", 0, false],
    ["README.md", 1, false],
  ])("%s at depth %i -> %s", (name, depth, expected) => {
    expect(isRemovableGeneratedFile(name, depth)).toBe(expected);
  });
});

describe("categoryLabel()", () => {
  test("prefixes first-level folders with the workspace scope", () => {
    expect(categoryLabel("api/core", FIRST_LEVEL)).toBe(
      "@graphql-markdown/core",
    );
  });

  test("leaves deeper folders unprefixed", () => {
    expect(categoryLabel("api/core/classes", FIRST_LEVEL + 1)).toBe("classes");
  });
});

describe("filesystem steps", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "docs-api-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test("removeGeneratedFiles() keeps root files and removes nested helper pages", async () => {
    await mkdir(join(root, "core", "deep"), { recursive: true });
    await writeFile(join(root, "generated.md"), "");
    await writeFile(join(root, "core", "generated.md"), "");
    await writeFile(join(root, "core", "keep.md"), "");
    await writeFile(join(root, "core", "deep", "modules.md"), "");

    await removeGeneratedFiles(root);

    expect(existsSync(join(root, "generated.md"))).toBe(true);
    expect(existsSync(join(root, "core", "keep.md"))).toBe(true);
    expect(existsSync(join(root, "core", "generated.md"))).toBe(false);
    expect(existsSync(join(root, "core", "deep", "modules.md"))).toBe(false);
  });

  test("createCategoryFiles() writes labelled category files for folders only", async () => {
    await mkdir(join(root, "core", "classes"), { recursive: true });
    await writeFile(join(root, "index.md"), "");

    await createCategoryFiles(root, FIRST_LEVEL, MAX_DEPTH);

    const top = JSON.parse(
      await readFile(join(root, "core", "_category_.json"), "utf8"),
    );
    const nested = JSON.parse(
      await readFile(join(root, "core", "classes", "_category_.json"), "utf8"),
    );
    expect(top).toEqual({
      label: "@graphql-markdown/core",
      link: { type: "generated-index" },
    });
    expect(nested.label).toBe("classes");
    expect(existsSync(join(root, "_category_.json"))).toBe(false);
  });

  test("createCategoryFiles() stops past the maximum depth", async () => {
    await mkdir(join(root, "core"), { recursive: true });

    await createCategoryFiles(root, MAX_DEPTH + 1, MAX_DEPTH);

    expect(existsSync(join(root, "core", "_category_.json"))).toBe(false);
  });
});
