import { describe, expect, test } from "vitest";

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  defaultSnapshotDir,
  resolveSnapshotDir,
} from "../../../src/snapshot/dir";

describe("defaultSnapshotDir", () => {
  test.each([undefined, null, "default"])(
    "keeps the unsuffixed directory for %s",
    (id) => {
      expect(defaultSnapshotDir(id)).toBe(".graphql-markdown/changelog");
    },
  );

  test("suffixes a custom instance id", () => {
    expect(defaultSnapshotDir("docs-v2")).toBe(
      ".graphql-markdown/changelog-docs-v2",
    );
  });

  test.each([
    ["../x", ".graphql-markdown/changelog-.._x"],
    ["a/b\\c", ".graphql-markdown/changelog-a_b_c"],
    ["", ".graphql-markdown/changelog-_"],
    [".", ".graphql-markdown/changelog-_"],
    ["..", ".graphql-markdown/changelog-_"],
  ])("sanitizes the hostile id %j", (id, expected) => {
    expect(defaultSnapshotDir(id)).toBe(expected);
  });
});

describe("resolveSnapshotDir", () => {
  let root: string;
  let project: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "changelog-dir-"));
    project = join(root, "project");
    mkdirSync(join(project, ".graphql-markdown"), { recursive: true });
    mkdirSync(join(root, "outside"));
    symlinkSync(
      join(root, "outside"),
      join(project, ".graphql-markdown", "changelog"),
    );
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test.each([true, false])(
    "rejects a default directory linking out of the project (trusted: %s)",
    async (trusted) => {
      await expect(resolveSnapshotDir({}, project, trusted)).rejects.toThrow(
        'Set "changelog.file", or replace the link by a folder.',
      );
    },
  );

  test("allows an explicit out-of-project file from a trusted source", async () => {
    await expect(
      resolveSnapshotDir({ file: "../outside" }, project, true),
    ).resolves.toBe(join(root, "outside"));
  });
});
