import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

// Every import path of the published versions must keep working. This needs the
// packages to be built: run `bun run build` first.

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

const toSpecifier = (name: string, path: string): string => {
  return path === "." ? name : `${name}/${path.slice("./".length)}`;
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
