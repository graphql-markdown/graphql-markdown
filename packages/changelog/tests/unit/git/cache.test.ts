import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  CACHE_DIR_NAME,
  hashDiffModule,
  pruneCache,
  type hashConfig as HashConfig,
} from "../../../src/git/cache";
import { DEFAULT_SNAPSHOT_DIR } from "../../../src/snapshot/source";
import { defaultSnapshotDir } from "../../../src/snapshot/dir";

const INPUT: Parameters<typeof HashConfig>[0] = {
  repoRoot: "/repo",
  sinceSha: undefined,
  labels: "tags",
  schemaPaths: ["schema.graphql"],
  maxEntries: 100,
  diff: undefined,
  tagsHash: "tags",
  diffModuleHash: undefined,
};

const hashWithVersions = async (
  changelogVersion: string,
  diffVersion: string,
): Promise<string> => {
  vi.resetModules();
  vi.doMock("../../../src/version", () => {
    return { VERSION: changelogVersion };
  });
  vi.doMock("@graphql-markdown/diff", () => {
    return { VERSION: diffVersion };
  });
  const { hashConfig } = await import("../../../src/git/cache");
  return hashConfig(INPUT);
};

describe("hashConfig", () => {
  afterEach(() => {
    vi.doUnmock("../../../src/version");
    vi.doUnmock("@graphql-markdown/diff");
    vi.resetModules();
  });

  test("is stable for the same versions", async () => {
    expect.assertions(1);
    const first = await hashWithVersions("1.0.0", "1.0.0");
    const second = await hashWithVersions("1.0.0", "1.0.0");
    expect(second).toBe(first);
  });

  test("changes with the changelog package version", async () => {
    expect.assertions(1);
    const first = await hashWithVersions("1.0.0", "1.0.0");
    const second = await hashWithVersions("1.0.1", "1.0.0");
    expect(second).not.toBe(first);
  });

  test("changes with the diff package version", async () => {
    expect.assertions(1);
    const first = await hashWithVersions("1.0.0", "1.0.0");
    const second = await hashWithVersions("1.0.0", "1.0.1");
    expect(second).not.toBe(first);
  });
});

describe("hashDiffModule with a package-name module", () => {
  let root: string;

  const install = (name: string, manifest: Record<string, unknown>): void => {
    const file = join(root, "node_modules", name, "package.json");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(manifest));
  };

  const fingerprint = async (module: string): Promise<string | undefined> => {
    return hashDiffModule(root, { module }, join(root, "index.js"));
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "changelog-module-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test("changes with the module version", async () => {
    expect.assertions(2);
    install("my-diff", { version: "1.0.0", exports: { ".": "./index.js" } });
    await expect(fingerprint("my-diff")).resolves.toBe("1.0.0");
    install("my-diff", { version: "1.0.1" });
    await expect(fingerprint("my-diff/subpath")).resolves.toBe("1.0.1");
  });

  test("changes with the inspector version of a module declaring it", async () => {
    expect.assertions(2);
    install("@scope/diff", {
      version: "1.0.0",
      dependencies: { "@graphql-inspector/core": "^9.0.0" },
    });
    install("@graphql-inspector/core", { version: "9.0.0" });
    await expect(fingerprint("@scope/diff")).resolves.toBe(
      "1.0.0 @graphql-inspector/core@9.0.0",
    );
    install("@graphql-inspector/core", { version: "9.0.1" });
    await expect(fingerprint("@scope/diff")).resolves.toBe(
      "1.0.0 @graphql-inspector/core@9.0.1",
    );
  });

  test("covers the default module and its inspector when none is set", async () => {
    expect.assertions(2);
    install("@graphql-markdown/diff", {
      version: "1.2.0",
      dependencies: { "@graphql-inspector/core": "^9.0.0" },
    });
    install("@graphql-inspector/core", { version: "9.0.0" });
    const from = join(root, "index.js");
    await expect(hashDiffModule(root, undefined, from)).resolves.toBe(
      "1.2.0 @graphql-inspector/core@9.0.0",
    );
    install("@graphql-inspector/core", { version: "9.0.1" });
    await expect(hashDiffModule(root, undefined, from)).resolves.toBe(
      "1.2.0 @graphql-inspector/core@9.0.1",
    );
  });

  test("asks the resolver when no node_modules folder has the package", async () => {
    expect.assertions(1);
    install("pnp-diff", { version: "2.0.0" });
    const resolved = join(root, "node_modules", "pnp-diff", "package.json");
    vi.resetModules();
    vi.doMock("node:module", () => {
      const resolve = Object.assign(
        () => {
          return resolved;
        },
        {
          paths: () => {
            return [];
          },
        },
      );
      return {
        createRequire: () => {
          return { resolve };
        },
      };
    });
    const cache = await import("../../../src/git/cache");

    await expect(
      cache.hashDiffModule(root, { module: "pnp-diff" }),
    ).resolves.toBe("2.0.0");
    vi.doUnmock("node:module");
    vi.resetModules();
  });

  test("is unknown for a module that cannot be read", async () => {
    expect.assertions(1);
    await expect(fingerprint("missing-diff")).resolves.toBe("unknown");
  });

  test("looks a package module up from the changelog package", async () => {
    expect.assertions(1);
    await expect(
      hashDiffModule(root, { module: "@graphql-markdown/diff" }),
    ).resolves.toMatch(/^\d+\.\d+\.\d+ @graphql-inspector\/core@\d+\./);
  });

  test("changes the config hash", async () => {
    expect.assertions(1);
    const { hashConfig } = await import("../../../src/git/cache");
    const first = hashConfig({ ...INPUT, diffModuleHash: "1.0.0" });
    const second = hashConfig({ ...INPUT, diffModuleHash: "1.0.1" });
    expect(second).not.toBe(first);
  });
});

describe("pruneCache next to snapshot folders", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "changelog-prune-"));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  test("never uses a snapshot folder name for the cache", () => {
    expect.assertions(2);
    const cacheDir = join(".graphql-markdown", CACHE_DIR_NAME);
    expect(cacheDir).not.toBe(DEFAULT_SNAPSHOT_DIR);
    expect(cacheDir).not.toBe(defaultSnapshotDir("cache"));
  });

  test.each(["changelog", "work-snapshots", CACHE_DIR_NAME])(
    "keeps the snapshots of the %s folder under tmpDir",
    async (folder) => {
      expect.assertions(1);
      const cacheDir = join(tmpDir, CACHE_DIR_NAME);
      const snapshotDir = join(tmpDir, folder);
      mkdirSync(cacheDir, { recursive: true });
      mkdirSync(snapshotDir, { recursive: true });
      const snapshots = Array.from({ length: 12 }, (_, index) => {
        return `2026-01-${String(index + 1).padStart(2, "0")}T00-00-00Z-abc.json`;
      });
      for (const name of snapshots) {
        writeFileSync(join(snapshotDir, name), "{}");
        utimesSync(join(snapshotDir, name), 0, 0);
      }

      await pruneCache(cacheDir);

      expect(readdirSync(snapshotDir).sort()).toStrictEqual(snapshots);
    },
  );
});
