/**
 * Turbo builds packages in parallel, so a package script must only write inside
 * its own folder. `tsgo --build` also builds, or cleans, the referenced projects:
 * it rewrote `types/dist` while other packages were reading it.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const PACKAGES_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../packages",
);

/**
 * Matches the options which put `tsc` and `tsgo` in build mode: the compiler
 * accepts one or two dashes, in any case.
 */
const BUILD_MODE = /\bts(?:c|go)\b.*\s--?(?:build|b)(?![\w-])/i;

/** Scripts which write files, and so must not reach outside their package. */
const WRITING_SCRIPTS = ["build", "clean"] as const;

interface Manifest {
  name: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const readJson = <T,>(path: string): T => {
  return JSON.parse(readFileSync(path, "utf8")) as T;
};

const packages = readdirSync(PACKAGES_DIR)
  .map((folder) => {
    return join(PACKAGES_DIR, folder);
  })
  .filter((dir) => {
    return existsSync(join(dir, "package.json"));
  })
  .map((dir) => {
    return { dir, manifest: readJson<Manifest>(join(dir, "package.json")) };
  });

describe("package builds stay in their own folder", () => {
  test.each(packages)("$manifest.name scripts do not use build mode", (pkg) => {
    const offending = Object.values(pkg.manifest.scripts ?? {}).filter(
      (script) => {
        return BUILD_MODE.test(script);
      },
    );

    expect(offending).toEqual([]);
  });

  test.each(packages)(
    "$manifest.name build and clean stay inside the package",
    (pkg) => {
      const offending = WRITING_SCRIPTS.filter((name) => {
        return pkg.manifest.scripts?.[name]?.includes("../");
      });

      expect(offending).toEqual([]);
    },
  );

  // An override replaces the root outputs: without the tsbuildinfo, a restored
  // package looks out of date to the compiler.
  test.each(
    packages.filter((pkg) => {
      return existsSync(join(pkg.dir, "turbo.json"));
    }),
  )("$manifest.name keeps the root build outputs", (pkg) => {
    const { tasks } = readJson<{
      tasks?: { build?: { outputs?: string[] } };
    }>(join(pkg.dir, "turbo.json"));

    expect(tasks?.build?.outputs).toBeUndefined();
  });

  // Without build mode, a referenced package is only built first when turbo
  // knows about it through the dependencies.
  test.each(
    packages.filter((pkg) => {
      return existsSync(join(pkg.dir, "tsconfig.json"));
    }),
  )("$manifest.name depends on every package it references", (pkg) => {
    const { references = [] } = readJson<{
      references?: { path: string }[];
    }>(join(pkg.dir, "tsconfig.json"));
    const declared = {
      ...pkg.manifest.dependencies,
      ...pkg.manifest.devDependencies,
    };

    const undeclared = references
      .map(({ path }) => {
        return readJson<Manifest>(join(pkg.dir, path, "package.json")).name;
      })
      .filter((name) => {
        return !(name in declared);
      });

    expect(undeclared).toEqual([]);
  });
});
