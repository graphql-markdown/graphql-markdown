import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SOURCE_DIR = join(__dirname, "../../src");

/** Neutral modules of the package a preset may import. */
const SHARED_MODULES = new Set([
  "../blocks.ts",
  "../defaults.ts",
  "../escape.ts",
  "../output.ts",
  "../version.ts",
]);

/** Specifier of an `import`, `export ... from` or dynamic `import()`. */
const SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g;

const presets = readdirSync(SOURCE_DIR, { withFileTypes: true })
  .filter((entry) => {
    return entry.isDirectory();
  })
  .map((entry) => {
    return entry.name;
  });

describe("preset imports", () => {
  test.each(presets)("%s does not depend on another preset", (preset) => {
    const source = readFileSync(join(SOURCE_DIR, preset, "index.ts"), "utf8");
    const forbidden = [...source.matchAll(SPECIFIER)]
      .map(([, specifier]) => {
        return specifier;
      })
      .filter((specifier) => {
        return specifier.startsWith(".")
          ? !SHARED_MODULES.has(specifier)
          : specifier.startsWith("@graphql-markdown/formatters");
      });

    expect(forbidden).toStrictEqual([]);
  });
});
