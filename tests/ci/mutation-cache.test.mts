import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";

import {
  checkReport,
  hashInputs,
  lockEntries,
  testSetup,
} from "../../.github/scripts/mutation-cache.mts";

const lockfile = [
  '    "@graphql-markdown/a": ["@graphql-markdown/a@workspace:packages/a"],',
  '    "lib": ["lib@1.0.0", "", { "dependencies": { "deep": "^1.0.0" } }, "x"],',
  '    "deep": ["deep@1.0.0", "", {}, "x"],',
  '    "rooted": ["rooted@1.0.0", "", {}, "x"],',
  '    "other": ["other@1.0.0", "", {}, "x"],',
].join("\n");

const spec = `import { run } from "../../src/a";
const input = 1;
describe("run", () => {
  beforeEach(() => reset());
  test("returns", () => {
    expect(run(input)).toBe(1);
  });
});
`;

const workspace: Record<string, string> = {
  "bun.lock": lockfile,
  "tsconfig.base.json": "{}",
  "packages/a/package.json": JSON.stringify({
    dependencies: { "@graphql-markdown/b": "workspace:^", lib: "^1.0.0" },
  }),
  "packages/a/src/a.ts": "export const run = 1;",
  "packages/a/README.md": "a",
  "packages/a/tests/unit/a.test.ts": spec,
  "packages/a/tests/__helpers__/reset.ts": 'import "rooted";',
  "packages/b/package.json": "{}",
  "packages/b/src/b.ts": "export const b = 1;",
  "packages/b/tests/unit/b.test.ts": "test('b', () => {});",
  "packages/c/src/c.ts": "export const c = 1;",
};

const hashWith = (
  changes: Record<string, string> = {},
  nodeVersion = "v24",
): string => {
  const files = { ...workspace, ...changes };
  return hashInputs(
    "a",
    Object.keys(files),
    (p) => {
      return files[p]!;
    },
    nodeVersion,
  );
};

describe("hashInputs()", () => {
  test.each([
    ["a mutated source", "packages/a/src/a.ts", "export const run = 2;"],
    [
      "the body of a test",
      "packages/a/tests/unit/a.test.ts",
      spec.replace("toBe(1)", "toBe(2)"),
    ],
    [
      "an added test",
      "packages/a/tests/unit/a.test.ts",
      spec.replace("  test(", '  // why\n  it("more", () => {});\n  test('),
    ],
    ["a readme", "packages/a/README.md", "b"],
    ["a dependency's test", "packages/b/tests/unit/b.test.ts", "changed"],
    ["an unrelated package", "packages/c/src/c.ts", "changed"],
    [
      "an unrelated lockfile entry",
      "bun.lock",
      lockfile.replace("other@1.0.0", "other@2.0.0"),
    ],
  ])("is kept after a change to %s", (_, file, content) => {
    expect(hashWith({ [file]: content })).toBe(hashWith());
  });

  test.each([
    ["a test helper", "packages/a/tests/__helpers__/reset.ts", "changed"],
    [
      "a constant of a test file",
      "packages/a/tests/unit/a.test.ts",
      spec.replace("input = 1", "input = 2"),
    ],
    [
      "a hook of a test file",
      "packages/a/tests/unit/a.test.ts",
      spec.replace("reset()", "undefined"),
    ],
    ["a dependency's source", "packages/b/src/b.ts", "changed"],
    ["a shared config", "tsconfig.base.json", '{"a":1}'],
    [
      "a transitive dependency",
      "bun.lock",
      lockfile.replace("deep@1.0.0", "deep@2.0.0"),
    ],
    [
      "a package imported from the root",
      "bun.lock",
      lockfile.replace("rooted@1.0.0", "rooted@2.0.0"),
    ],
  ])("changes after a change to %s", (_, file, content) => {
    expect(hashWith({ [file]: content })).not.toBe(hashWith());
  });

  test("changes with the Node.js version", () => {
    expect(hashWith({}, "v26")).not.toBe(hashWith());
  });
});

describe("testSetup()", () => {
  test("keeps everything but the tests", () => {
    expect(
      testSetup(`const a = [1];
// why
test("a", () => {});
test.extend({ a: 1 });
for (const row of a) {
  it(row, () => {});
}`),
    ).toBe(`const a = [1];
test.extend({ a: 1 });
for (const row of a) {
}`);
  });

  test.each([
    ["test.each([1, 2])", "test.each([1])"],
    ["it.for([1, 2])", "it.for([1])"],
    ["test.skipIf(isWindows)", "test.skipIf(true)"],
    ["it.runIf(isLinux)", "it.runIf(false)"],
    ["test.concurrent.each([1, 2])", "test.concurrent.each([1])"],
    ["test.each`\n a\n ${1}\n`", "test.each`\n a\n ${2}\n`"],
    ["const only = test.skipIf(isWindows);\nonly", "const only = test;\nonly"],
    ["test.concurrent", "test"],
  ])("sees a change of %s", (before, after) => {
    expect(testSetup(`${before}("a", () => {});`)).not.toBe(
      testSetup(`${after}("a", () => {});`),
    );
  });

  test.each(["test", "it.concurrent", "test.each([1])", "it.skipIf(x)"])(
    "ignores the arguments of %s",
    (callee) => {
      expect(
        testSetup(`${callee}("a", { retry: 2 }, () => {
  run(1);
});`),
      ).toBe(testSetup(`${callee}("b", () => run(2));`));
    },
  );

  test.each([
    "test.each`\n a\n ${1}\n`",
    "test.for`\n a\n ${1}\n`",
    "test.concurrent.each`\n a\n ${1}\n`",
    "test.sequential.each`\n a\n ${1}\n`",
  ])("sees a change in the body of %s", (callee) => {
    const source = `${callee}("a", () => run(1));`;
    expect(testSetup(source)).toBe(source);
  });

  test.each(["describe.each([1, 2])", "describe.skipIf(isWindows)"])(
    "keeps %s",
    (callee) => {
      expect(testSetup(`${callee}("a", () => {});`)).toContain(callee);
    },
  );

  test.each(['const a = "x y";', "const a = `x\ny`;"])(
    "sees a change of whitespace in %s",
    (code) => {
      expect(testSetup(code)).not.toBe(
        testSetup(code.replace(/[ \n]y/, "  y")),
      );
    },
  );
});

describe("lockEntries()", () => {
  test("follows the dependencies of the named packages", () => {
    expect(lockEntries(lockfile, ["lib"])).toEqual([
      expect.stringContaining("deep@1.0.0"),
      expect.stringContaining("lib@1.0.0"),
    ]);
  });
});

describe("checkReport()", () => {
  const directory = mkdtempSync(join(tmpdir(), "mutation-cache-"));
  const path = join(directory, "report.json");

  afterAll(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  test("keeps a usable report", () => {
    const mutant = { location: { start: {}, end: {} } };
    writeFileSync(
      path,
      JSON.stringify({ files: { a: { source: "", mutants: [mutant] } } }),
    );

    expect(checkReport(path)).toBe(true);
    expect(existsSync(path)).toBe(true);
  });

  test.each(['{"files": {', "null", "{}", '{"files":{"a":{"mutants":[{}]}}}'])(
    "deletes the damaged report %s",
    (content) => {
      writeFileSync(path, content);

      expect(checkReport(path)).toBe(false);
      expect(existsSync(path)).toBe(false);
    },
  );

  test("reports a missing file", () => {
    expect(checkReport(path)).toBe(false);
  });
});
