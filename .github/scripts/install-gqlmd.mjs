// @ts-check

// Installs the local tgz of the named packages' transitive
// `@graphql-markdown/*` dependencies into the current project, so their
// `^x.y.z` ranges resolve to local builds instead of the registry. Unrelated
// workspace packages (e.g. nuxt-theme) are not installed. The named packages
// themselves are skipped: callers install them afterwards, once the graphql
// version is pinned. Consumes the workspace build order directly.
//
// Must be run from within the target project directory (the caller cd's into it).
//
// Usage: node install-gqlmd.mjs <package-tgz-dir> <package>...
//   <package> is a short name, e.g. `cli docusaurus`.

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const [pkgDirArg, ...packages] = process.argv.slice(2);
if (!pkgDirArg || packages.length === 0) {
  console.error("usage: install-gqlmd.mjs <package-tgz-dir> <package>...");
  process.exit(1);
}

// Capture cwd and resolve paths before importing build-packages: its transitive
// dependencies-utils import chdir()s the process as a side effect, which would
// otherwise move us out of the target project directory.
const projectDir = process.cwd();
const pkgDir = resolve(projectDir, pkgDirArg);

const { getBuildSequence } =
  await import("../../packages/tooling-config/scripts/build-packages.mts");

const tarballs = getBuildSequence(packages)
  .filter((pkg) => {
    return !packages.includes(pkg);
  })
  .map((pkg) => {
    return resolve(pkgDir, `graphql-markdown-${pkg}.tgz`);
  });

if (tarballs.length === 0) {
  process.exit(0);
}

const result = spawnSync("npm", ["install", "--save", ...tarballs], {
  cwd: projectDir,
  stdio: "inherit",
});
if (result.error) {
  console.error(`npm install failed: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
