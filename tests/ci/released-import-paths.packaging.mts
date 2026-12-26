import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, sep } from "node:path";

import { describe, expect, test } from "vitest";

import { isMissingTarget } from "../../packages/tooling-config/scripts/released-import-paths.mts";

// Every import path of the published versions must keep working. This needs the
// packages to be built: run `bun run build` first.
//
// released-import-paths.json is generated from the latest npm tarballs by
// `bun run released-import-paths:update` (packages/tooling-config/scripts/
// released-import-paths.mts): run it after each release, and commit the result.
// A pattern path such as `./*` is resolved with a probe subpath.
//
// Checked, for each recorded path: it resolves with `require` and with `import`,
// and its JavaScript file comes with a declaration file. Also checked: every
// `types` target of each package's `exports` map exists (a target with `*` must
// match at least one file).
//
// Not checked: the names each module exports. A removed export is not caught by
// this test. Packages without an `exports` map in their published version (such
// as `@graphql-markdown/types` and `create-graphql-markdown-docs`) have no
// recorded paths.

interface ReleasedPackage {
  version: string;
  paths: string[];
}

const repoRoot = join(import.meta.dirname, "..", "..");

const released = JSON.parse(
  readFileSync(join(import.meta.dirname, "released-import-paths.json"), "utf8"),
) as Record<string, ReleasedPackage>;

const packageDir = (name: string): string => {
  return join(repoRoot, "packages", name.replace("@graphql-markdown/", ""));
};

// Stands for any subpath matched by a pattern path such as `./*`.
const PROBE_SUBPATH = "import-paths-probe";

const toSpecifier = (name: string, path: string): string => {
  if (path === ".") {
    return name;
  }
  const subpath = path.slice("./".length);
  return `${name}/${subpath.replaceAll("*", PROBE_SUBPATH)}`;
};

// A package resolves its own name through its `exports`, like a dependant does.
const requireFrom = (name: string): NodeJS.Require => {
  return createRequire(join(packageDir(name), "package.json"));
};

const resolveEsm = (name: string, specifiers: string[]): string[] => {
  const script = `
    import { fileURLToPath } from "node:url";
    const paths = process.argv.slice(1).map((specifier) =>
      fileURLToPath(import.meta.resolve(specifier)));
    process.stdout.write(JSON.stringify(paths));`;
  return JSON.parse(
    execFileSync(
      process.execPath,
      ["--input-type=module", "-e", script, "--", ...specifiers],
      { cwd: packageDir(name), encoding: "utf8" },
    ),
  ) as string[];
};

const missingFiles = (files: string[]): string[] => {
  return files.filter((file) => {
    // A compiled module must come with its type declarations.
    const types = file.endsWith(".js") ? file.replace(/\.js$/, ".d.ts") : file;
    return !existsSync(file) || !existsSync(types);
  });
};

describe.each(Object.entries(released))("%s", (name, { paths }) => {
  const specifiers = paths.map((path) => {
    return toSpecifier(name, path);
  });

  test("resolves every released path with require", () => {
    const files = specifiers.map((specifier) => {
      return requireFrom(name).resolve(specifier);
    });

    expect(missingFiles(files)).toEqual([]);
  });

  test("resolves every released path with import", () => {
    expect(missingFiles(resolveEsm(name, specifiers))).toEqual([]);
  });
});

describe("import paths table of the upgrade guide", () => {
  const core = "@graphql-markdown/core";
  const rows = readFileSync(
    join(repoRoot, "docs", "guides", "upgrade-1-47.md"),
    "utf8",
  )
    .split("\n")
    .filter((line) => {
      return line.startsWith(`| \`${core}/`);
    })
    .map((line) => {
      const [, oldPath, newPath, rootNames] = line.split("|").map((cell) => {
        return cell.trim().replaceAll("`", "");
      });
      return { oldPath, newPath, rootNames: rootNames.split(", ") };
    });

  test("lists the moved paths", () => {
    expect(rows.length).toBeGreaterThan(0);
  });

  test.each(rows)(
    "$oldPath moved to $newPath",
    ({ oldPath, newPath, rootNames }) => {
      const load = requireFrom(core);

      expect(load.resolve(oldPath)).toBe(load.resolve(newPath));
      // A cell without root names reads "_none_ (use the new path)".
      for (const name of rootNames.filter((cell) => {
        return !cell.startsWith("_none_");
      })) {
        expect(load(core)).toHaveProperty(name);
      }
    },
  );
});

// Every `types` target of an exports map, at any depth.
const typesTargets = (exports: unknown): string[] => {
  if (exports === null || typeof exports !== "object") {
    return [];
  }
  return Object.entries(exports).flatMap(([key, value]) => {
    return key === "types" && typeof value === "string"
      ? [value]
      : typesTargets(value);
  });
};

describe.each(Object.keys(released))("%s types targets", (name) => {
  test("every types target of the exports map exists", () => {
    const pkg = JSON.parse(
      readFileSync(join(packageDir(name), "package.json"), "utf8"),
    ) as { exports?: unknown };

    const missing = typesTargets(pkg.exports).filter((target) => {
      return isMissingTarget(packageDir(name), target);
    });
    expect(missing).toEqual([]);
  });
});

// Only the files listed in the exports map of these packages are public, so a new
// internal file stays private. The map itself is checked: a key with `*` would
// expose files nobody listed, and the three conditions of an entry must not
// diverge.
//
// Each package comes with the pattern keys it may have, and the file each one
// points to. diff 1.2.0 is published with `./*` resolving any subpath to the
// package root, so this pattern must stay and must not point anywhere else.
const LISTED_FILES_PACKAGES: Record<string, Record<string, string>> = {
  "@graphql-markdown/core": {},
  "@graphql-markdown/diff": { "./*": "./dist/index.js" },
  "@graphql-markdown/utils": {},
};

describe.each(Object.entries(LISTED_FILES_PACKAGES))(
  "%s exposes only its listed files",
  (name, allowedPatterns) => {
    const dir = packageDir(name);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
      exports: Record<string, { default?: { default?: string } }>;
    };
    const entries = Object.entries(pkg.exports).filter(([key]) => {
      return key !== "./package.json";
    });

    test("no exports key is an unexpected pattern", () => {
      const patterns = entries
        .filter(([key]) => {
          return key.includes("*");
        })
        .map(([key, entry]) => {
          return [key, entry.default?.default];
        });
      expect(Object.fromEntries(patterns)).toEqual(allowedPatterns);
    });

    test.each(entries)(
      "%s has the same types and file for every condition",
      (_key, entry) => {
        const file = entry.default?.default;
        const target = {
          types: file?.replace(/\.js$/, ".d.ts"),
          default: file,
        };
        expect(entry).toStrictEqual({
          require: target,
          import: target,
          default: target,
        });
      },
    );

    // Sanity check of what Node does with the map: a compiled file is reached by
    // its own subpath (the file path without `.js`) only when the map has this
    // subpath as a key, or when an allowed pattern points to that very file.
    test("a compiled file resolves by its own subpath only when it is listed", () => {
      const load = requireFrom(name);
      const compiled = readdirSync(join(dir, "dist"), { recursive: true })
        .map((entry) => {
          return String(entry).split(sep).join("/");
        })
        .filter((file) => {
          return file.endsWith(".js");
        });

      const resolvesToItself = (file: string): boolean => {
        try {
          const resolved = load.resolve(`${name}/${file.replace(/\.js$/, "")}`);
          return resolved === join(dir, "dist", file);
        } catch {
          return false;
        }
      };
      const isListed = (file: string): boolean => {
        return (
          Object.hasOwn(pkg.exports, `./${file.replace(/\.js$/, "")}`) ||
          Object.values(allowedPatterns).includes(`./dist/${file}`)
        );
      };
      const mismatches = compiled.filter((file) => {
        return resolvesToItself(file) !== isListed(file);
      });
      expect(mismatches).toEqual([]);
    });
  },
);
