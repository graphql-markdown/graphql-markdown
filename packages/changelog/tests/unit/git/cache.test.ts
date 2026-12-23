import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { CHANGELOG_VERSION, DIFF_VERSION } from "../../../src/git/cache";

const readPackageJsonVersion = (relativePath: string): string => {
  const file = fileURLToPath(new URL(relativePath, import.meta.url));
  const { version } = JSON.parse(readFileSync(file, "utf8")) as {
    version: string;
  };
  return version;
};

describe("cache version keys", () => {
  test("CHANGELOG_VERSION is the changelog package version", () => {
    expect(CHANGELOG_VERSION).toBe(
      readPackageJsonVersion("../../../package.json"),
    );
    expect(CHANGELOG_VERSION).not.toBe("unknown");
  });

  test("DIFF_VERSION is the diff package version", () => {
    expect(DIFF_VERSION).toBe(
      readPackageJsonVersion("../../../../diff/package.json"),
    );
    expect(DIFF_VERSION).not.toBe("unknown");
  });
});
