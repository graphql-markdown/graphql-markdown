import { describe, expect, test } from "vitest";

import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { GraphQLSchema } from "@graphql-markdown/types";

import { generateChangelogResult } from "../../../src";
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
        "Replace the link by the real folder, with its files",
      );
    },
  );

  test("allows an explicit out-of-project file from a trusted source", async () => {
    await expect(
      resolveSnapshotDir({ file: "../outside" }, project, true),
    ).resolves.toBe(join(root, "outside"));
  });
});

describe("resolveSnapshotDir with a link leading nowhere", () => {
  let project: string;

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), "changelog-dir-"));
  });

  afterEach(() => {
    rmSync(project, { recursive: true, force: true });
  });

  const link = (target: string, path: string): void => {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    symlinkSync(target, join(project, path));
  };

  test.each([
    ["dangling folder", "../../nowhere", ".graphql-markdown/changelog"],
    ["dangling parent", "../nowhere", ".graphql-markdown"],
    ["loop", "changelog", ".graphql-markdown/changelog"],
  ])(
    "rejects a %s, naming it relative to the project",
    async (_label, target, path) => {
      link(target, path);

      await expect(resolveSnapshotDir({}, project, true)).rejects.toThrow(
        'Invalid snapshot directory ".graphql-markdown/changelog"',
      );
      await expect(
        generateChangelogResult(
          { source: "snapshot" },
          {} as GraphQLSchema,
          "schema.graphql",
          join(project, "tmp"),
          null,
          { cwd: project, trusted: true },
        ),
      ).rejects.toThrow("Replace the link by the real folder");
    },
  );

  // Permission bits do not apply to root, nor on Windows.
  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "rejects a directory which cannot be inspected",
    async () => {
      const parent = join(project, ".graphql-markdown");
      mkdirSync(join(parent, "changelog"), { recursive: true });
      chmodSync(parent, 0o000);

      try {
        await expect(
          resolveSnapshotDir({}, project, true),
        ).rejects.toMatchObject({
          message:
            'The snapshot directory ".graphql-markdown/changelog" cannot be read (permission denied, EACCES): check that it is a folder and that you have permission to read it. If this is not your snapshot folder, correct "changelog.file".',
          cause: { code: "EACCES" },
        });
      } finally {
        chmodSync(parent, 0o755);
      }
    },
  );

  test("accepts a directory below a file, which stays inside the project", async () => {
    writeFileSync(join(project, "file"), "");

    await expect(
      resolveSnapshotDir({ file: "file/sub" }, project, false),
    ).resolves.toBe(join(project, "file", "sub"));
  });

  test("advises to move the folder of a file outside the project", async () => {
    await expect(
      resolveSnapshotDir({ file: "../history" }, project, false),
    ).rejects.toThrow("Move the existing snapshot folder into the project");
  });

  test("advises to replace the link of a file inside the project", async () => {
    link("../nowhere", "s");

    await expect(
      resolveSnapshotDir({ file: "s" }, project, false),
    ).rejects.toThrow("Replace the link by the real folder, with its files");
  });

  test("rejects an untrusted file below a dangling link", async () => {
    link("../nowhere", "s");

    await expect(
      resolveSnapshotDir({ file: "s/sub" }, project, false),
    ).rejects.toThrow('Invalid "changelog.file" "s/sub"');
  });
});
