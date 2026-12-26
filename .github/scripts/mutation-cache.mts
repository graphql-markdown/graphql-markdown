// Guards the Stryker incremental report that mutation.yml caches between runs.
//
// Incremental mode reuses a result unless it sees a change in the mutated code
// or in the body of a test. It does not see anything else, so `hash` covers the
// other inputs and is part of the cache key: a change to one of them starts a
// full run. These are
//   - the package's own helpers, fixtures, snapshots and configs,
//   - the code of a test file outside its tests (imports, mocks, hooks, shared
//     constants, test tables and conditions), which Stryker attributes to no
//     test or to the wrong one,
//   - the workspace packages it depends on, the shared configs and the files
//     that define the run itself,
//   - the lockfile entries of everything it installs or imports, transitive
//     ones included, and the Node.js version.
// The rest of `bun.lock` is left out, so that an unrelated dependency update
// does not empty every cache.
//
// Still not seen: a change in one source file that alters what a test can
// detect in another one. Only a run that tests every mutant catches that.
//
// Usage: node mutation-cache.mts hash <package>
//        node mutation-cache.mts check <path/to/stryker-incremental.json>
//
// `check` deletes a damaged report, which Stryker would otherwise crash on, and
// exits with 1 when there is no usable report.
//
// Run directly by Node (>= 22.18) through type stripping, so it must stay
// within erasable syntax: no enums, no parameter properties, no namespaces.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const SCOPE = "@graphql-markdown/";

// Characters of the digest kept in the cache key, which is limited to 512.
const HASH_LENGTH = 16;

// Shared by every package; its other folders do not affect test results.
const SHARED_PACKAGE = "tooling-config";
const SHARED_INPUTS =
  /^(?:tsconfig\.base\.json$|patches\/|packages\/tooling-config\/(?:stryker|tsconfig|vitest)\/|\.github\/(?:actions\/setup\/|workflows\/mutation\.yml$|scripts\/mutation-(?:cache|shards)\.mts$))/;

// Installed at the root, and able to change what a mutant run reports.
const TOOLS = [
  "@stryker-mutator/core",
  "@stryker-mutator/typescript-checker",
  "@stryker-mutator/vitest-runner",
  "typescript",
  "vite",
  "vitest",
];

const TEST_FUNCTIONS = new Set(["it", "test"]);
// `test.extend` or `test.beforeEach` set tests up, so they are not listed.
const TEST_MODIFIERS = new Set([
  "concurrent",
  "each",
  "fails",
  "for",
  "only",
  "runIf",
  "sequential",
  "skip",
  "skipIf",
  "todo",
]);
// Calling one of these registers no test: it returns the function that does.
const TEST_FACTORIES = new Set(["each", "for", "runIf", "skipIf"]);

const IMPORT_SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*|\bvi\.\w+\(\s*)["']((?:@[\w.-]+\/)?[\w.-]+)[^"']*["']/g;

interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export type ReadFile = (path: string) => string;

const dependencyNames = (manifest: Manifest): string[] => {
  return Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
  });
};

const isTestCall = (node: ts.Node): node is ts.CallExpression => {
  if (
    !ts.isCallExpression(node) ||
    (ts.isPropertyAccessExpression(node.expression) &&
      TEST_FACTORIES.has(node.expression.name.text))
  ) {
    return false;
  }
  let callee: ts.Expression = node.expression;
  // Unwraps `test.skip.each(table)` down to `test`.
  while (!ts.isIdentifier(callee)) {
    if (ts.isCallExpression(callee)) {
      callee = callee.expression;
    } else if (
      ts.isPropertyAccessExpression(callee) &&
      TEST_MODIFIERS.has(callee.name.text)
    ) {
      callee = callee.expression;
    } else {
      // Among others a template table, as in test.each`...`: Vitest reports a
      // wrong location for those tests, so Stryker may not notice a change in
      // their body.
      return false;
    }
  }
  return TEST_FUNCTIONS.has(callee.text);
};

/**
 * The code of a test file without what Stryker tracks itself. Vitest locates a
 * test at its final call, so a table or a condition before that call, as in
 * `test.each(table)("name", fn)`, is kept. A test with a template table, as in
 * test.each`...`("name", fn), is kept whole.
 */
export const testSetup = (source: string): string => {
  const file = ts.createSourceFile(
    "test.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
  );
  const kept: string[] = [];
  let position = 0;
  const visit = (node: ts.Node): void => {
    const call = ts.isExpressionStatement(node) ? node.expression : node;
    if (isTestCall(call)) {
      // A plain `test(...)` goes from its full start, comments included. Else
      // the whole callee is kept, and only the arguments of the final call go.
      const end = ts.isIdentifier(call.expression)
        ? node.getFullStart()
        : call.expression.end;
      kept.push(source.slice(position, end));
      position = node.end;
    } else {
      ts.forEachChild(node, visit);
    }
  };
  visit(file);
  kept.push(source.slice(position));
  // Whitespace is left as it is: it can be part of a string or a template.
  return kept.join("");
};

/** What of a file of the mutated package is hashed, if anything. */
const ownInput = (path: string, read: () => string): string | undefined => {
  if (
    path.endsWith(".md") ||
    path.startsWith("tests/bench/") ||
    /^src\/.*\.ts$/.test(path)
  ) {
    return undefined;
  }
  return /^tests\/(?!.*__data__).*\.(?:spec|test)\.ts$/.test(path)
    ? testSetup(read())
    : read();
};

/** A dependency is used through its sources; its own tests do not matter. */
const isDependencyInput = (path: string): boolean => {
  return !(path.endsWith(".md") || path.startsWith("tests/"));
};

/** `bun.lock` has one line per resolved package: `"<key>": ["<name>@<version>"`. */
const indexLockfile = (lockfile: string): Map<string, string[]> => {
  const entries = new Map<string, string[]>();
  for (const line of lockfile.split("\n")) {
    const [, name] =
      /^\s*"[^"]+": \["((?:@[^"/]+\/)?[^"@/]+)@/.exec(line) ?? [];
    if (name) {
      entries.set(name, [...(entries.get(name) ?? []), line.trim()]);
    }
  }
  return entries;
};

const lockedDependencies = (line: string): string[] => {
  const blocks = line.matchAll(
    /"(?:dependencies|optionalDependencies|peerDependencies)": \{([^}]*)\}/g,
  );
  return [...blocks].flatMap(([, block]) => {
    return [...block.matchAll(/"([^"]+)":/g)].map(([, name]) => {
      return name;
    });
  });
};

/** The lockfile lines of the named packages and of all they depend on. */
export const lockEntries = (
  lockfile: string,
  names: Iterable<string>,
): string[] => {
  const entries = indexLockfile(lockfile);
  const wanted = new Set(names);
  const found: string[] = [];
  // A `Set` also visits the entries added while it is being iterated.
  for (const name of wanted) {
    for (const line of entries.get(name) ?? []) {
      found.push(line);
      for (const dependency of lockedDependencies(line)) {
        wanted.add(dependency);
      }
    }
  }
  return found.toSorted();
};

/** The package with the workspaces it depends on, and their other packages. */
const dependencyClosure = (
  packageName: string,
  readFile: ReadFile,
): { workspaces: Set<string>; external: Set<string> } => {
  const workspaces = new Set([packageName]);
  const external = new Set(TOOLS);
  for (const workspace of workspaces) {
    const manifest = JSON.parse(
      readFile(`packages/${workspace}/package.json`),
    ) as Manifest;
    for (const name of dependencyNames(manifest)) {
      if (!name.startsWith(SCOPE)) {
        external.add(name);
      } else if (name !== `${SCOPE}${SHARED_PACKAGE}`) {
        workspaces.add(name.slice(SCOPE.length));
      }
    }
  }
  return { workspaces, external };
};

/** What of a tracked file is hashed, if anything. */
const hashedContent = (
  file: string,
  packageName: string,
  workspaces: ReadonlySet<string>,
  readFile: ReadFile,
): string | undefined => {
  if (SHARED_INPUTS.test(file)) {
    return readFile(file);
  }
  const [, workspace, path] = /^packages\/([^/]+)\/(.+)$/.exec(file) ?? [];
  if (!workspace || !path || !workspaces.has(workspace)) {
    return undefined;
  }
  if (workspace === packageName) {
    return ownInput(path, () => {
      return readFile(file);
    });
  }
  return isDependencyInput(path) ? readFile(file) : undefined;
};

/** Tests can import packages that are only installed at the root. */
const importedPackages = (
  files: readonly string[],
  readFile: ReadFile,
): string[] => {
  return files
    .filter((file) => {
      return /\.[cm]?[jt]s$/.test(file);
    })
    .flatMap((file) => {
      return [...readFile(file).matchAll(IMPORT_SPECIFIER)].map(([, name]) => {
        return name;
      });
    });
};

export const hashInputs = (
  packageName: string,
  trackedFiles: readonly string[],
  readFile: ReadFile,
  nodeVersion: string,
): string => {
  const { workspaces, external } = dependencyClosure(packageName, readFile);
  const files = trackedFiles.toSorted();
  const hash = createHash("sha256").update(`${nodeVersion}\0`);
  for (const file of files) {
    const content = hashedContent(file, packageName, workspaces, readFile);
    if (content !== undefined) {
      hash.update(`${file}\0${content}\0`);
    }
  }
  const ownFiles = files.filter((file) => {
    return file.startsWith(`packages/${packageName}/`);
  });
  const names = [...external, ...importedPackages(ownFiles, readFile)];
  hash.update(lockEntries(readFile("bun.lock"), names).join("\n"));
  return hash.digest("hex").slice(0, HASH_LENGTH);
};

/** Whether `report` has the parts Stryker reads back without validating them. */
const isReusable = (report: {
  files?: Record<string, { source?: unknown; mutants?: unknown }>;
}): boolean => {
  const files = Object.values(report.files ?? {});
  return (
    files.length > 0 &&
    files.every(({ source, mutants }) => {
      return (
        typeof source === "string" &&
        Array.isArray(mutants) &&
        mutants.every((mutant) => {
          return mutant?.location?.start && mutant.location.end;
        })
      );
    })
  );
};

export const checkReport = (path: string): boolean => {
  try {
    if (isReusable(JSON.parse(readFileSync(path, "utf-8")))) {
      return true;
    }
  } catch {
    // Missing or unreadable: handled like any other unusable report.
  }
  rmSync(path, { force: true });
  return false;
};

const main = ([command, argument]: string[]): void => {
  if (command === "check" && argument) {
    process.exitCode = checkReport(argument) ? 0 : 1;
  } else if (command === "hash" && argument) {
    const files = execFileSync("git", ["ls-files", "-z"], {
      encoding: "utf-8",
      maxBuffer: Number.POSITIVE_INFINITY,
    })
      .split("\0")
      .filter(Boolean);
    const read: ReadFile = (path) => {
      return readFileSync(path, "utf-8");
    };
    process.stdout.write(
      `${hashInputs(argument, files, read, process.version)}\n`,
    );
  } else {
    console.error("usage: mutation-cache.mts <hash package | check report>");
    process.exitCode = 2;
  }
};

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.argv.slice(2));
}
