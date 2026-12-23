import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const SOURCE_DIR = resolve(__dirname, "../../src");

/** The package entry point, which re-exports every preset by design. */
const BARREL = "index.ts";

/**
 * Specifier of an `import`, `export ... from` or dynamic `import()`. `$` is
 * excluded to skip the interpolated package names of log messages.
 */
const SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"'$]+)["']/g;

const sources = readdirSync(SOURCE_DIR, { recursive: true, encoding: "utf8" })
  .filter((file) => {
    return file.endsWith(".ts") && file !== BARREL;
  })
  .map((file) => {
    return file.split(sep).join("/");
  });

/** Preset folder a source path belongs to, if any. */
const presetOf = (path: string): string | undefined => {
  const [first, ...rest] = path.split(sep).join("/").split("/");
  return rest.length > 0 ? first : undefined;
};

/** Tells whether a specifier in `file` reaches a preset other than its own. */
const reachesAnotherPreset = (file: string, specifier: string): boolean => {
  if (!specifier.startsWith(".")) {
    return specifier.startsWith("@graphql-markdown/formatters");
  }
  const target = relative(
    SOURCE_DIR,
    resolve(SOURCE_DIR, dirname(file), specifier),
  );
  // the barrel reaches every preset
  if (target === "" || target === BARREL) {
    return true;
  }
  const preset = presetOf(target);
  return preset !== undefined && preset !== presetOf(file);
};

describe("preset imports", () => {
  test.each(sources)("%s does not depend on another preset", (file) => {
    const source = readFileSync(join(SOURCE_DIR, file), "utf8");
    const forbidden = [...source.matchAll(SPECIFIER)]
      .map(([, specifier]) => {
        return specifier;
      })
      .filter((specifier) => {
        return reachesAnotherPreset(file, specifier);
      });

    expect(forbidden).toStrictEqual([]);
  });
});
