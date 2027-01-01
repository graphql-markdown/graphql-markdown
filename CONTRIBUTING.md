# Contributing guide

First things first, thank you for taking the time to contribute.

Take this document as a set of guidelines, not rules, for contributing to this project. In any case, use your best judgment and feel free to propose changes to this document in a pull request.

> If this is your first time contributing to an open source project, then you should start with the section [First time contributor](#first-time-contributor), and then continue with [Getting started](#getting-started).

**Don't forget to read our [code of conduct](CODE_OF_CONDUCT.md).**

## Table of Contents

- [First time contributor](#first-time-contributor)
- [Getting started](#getting-started)
  - [Pre-requisites](#pre-requisites)
  - [Create a repository branch](#create-a-repository-branch)
- [Make your changes](#make-your-changes)
  - [Documentation](#documentation)
  - [Code](#code)
  - [Committing changes](#committing-changes)
  - [Changesets](#changesets)
- [Coding style](#coding-style)
  - [Code structure](#code-structure)
  - [Dependencies](#dependencies)
  - [Tests](#tests)
  - [Build documentation](#build-documentation)
  - [API Documentation](#api-documentation)
  - [Publishing Packages](#publishing-packages)
  - [Troubleshooting](#troubleshooting)

## First time contributor

We all started somewhere. And, before getting started, you might want to be familiar with some of the basic concepts used in open source projects:

- code versioning with Git
- project forking with GitHub
- pushing a pull request with GitHub

Many people did a great job at explaining those concepts. Here are a few resources:

- [How to Contribute to Open Source](https://opensource.guide/how-to-contribute/): a guide to making open source contributions
- [Hello Open Source](https://github.com/mazipan/hello-open-source): a repository to learn about open source code contributions flow
- [First Contributions](https://github.com/firstcontributions/first-contributions): a repository to learn how to make your first contribution

You are now all set for your first contribution :tada:

## Getting started

### Pre-requisites

If you aim at a code contribution, you will need the following tools:

- [git](https://git-scm.com/book/en/v2/Getting-Started-Installing-Git)
- [nvm](https://github.com/nvm-sh/nvm#installing-and-updating) (macOS and Linux) or [nvm-windows](https://github.com/coreybutler/nvm-windows) (Windows)
- [typescript](https://www.typescriptlang.org/docs/handbook/typescript-in-5-minutes.html)
- [bun](https://bun.com/docs)

This project is fully compatible with [GitHub Codespaces](https://github.com/features/codespaces). However, if you prefer a local environment, then we recommend [VS Code](https://code.visualstudio.com/download) for this project.

### Create a repository branch

- Fork this repository ([doc](https://docs.github.com/en/get-started/quickstart/fork-a-repo))
- Create a new branch in your forked repository ([doc](https://docs.github.com/en/github/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-and-deleting-branches-within-your-repository))
  - We are using a branch naming convention:
    - feature: `feature/short-description-of-the-change`
    - fix: `fix/short-description-of-the-fix`, you can also reference an existing issue, eg `fix/issue-456`
    - documentation: `doc/short-description-of-the-change`

If you aim at a code contribution, you will need to perform a few additional steps:

- checkout your forked repository to your computer ([doc](https://docs.github.com/en/repositories/creating-and-managing-repositories/cloning-a-repository)).

- install the node version defined in `.nvmrc` using nvm

  ```shell
  nvm install
  nvm use
  ```

- from the local folder, install repository packages

  ```shell
  bun install
  ```

- from the local folder, check that everything is working

  ```shell
  bun run lint
  bun run build
  bun run test:unit
  bun run test:integration
  ```

A package's `build` script builds that package only. If its dependencies are not built yet, it fails with errors such as `error TS2307: Cannot find module '@graphql-markdown/types' or its corresponding type declarations.` To build a package with its dependencies, run this from the root folder, with the name of your package:

```shell
bun run build -- --filter=@graphql-markdown/core
```

## Make your changes

> **Keep changes small and focused.** This means a pull request should only aim at one purpose: fixing a typo in the documentation, fixing one bug at a time, changing one behaviour.

### Documentation

The project uses Markdown for writing documentation ([doc](https://docs.github.com/en/github/writing-on-github/getting-started-with-writing-and-formatting-on-github/about-writing-and-formatting-on-github)).

You should edit the documentation or add new documentation files directly in your branch from your GitHub fork.

#### Which kind of page?

The documentation follows the [Divio documentation system](https://docs.divio.com/documentation-system/), which has four kinds of page. Pick the one that matches what the reader needs:

- **Tutorial** (`docs/tutorial.md`): learning by doing. Test: does it take a newcomer through one working result, step by step?
- **How-to guide** (`docs/guides/`, `docs/customize/`, `docs/troubleshooting.md`): solving one task. Test: does it start from a goal, such as "load a schema from a URL"?
- **Reference** (`docs/reference/` and the generated [API](https://graphql-markdown.dev/api/)): facts to look up. Test: is it a list of options, values or behaviour that the reader checks while working?
- **Explanation** (`docs/explanation/`): background and reasoning. Test: does it answer "why" or "how does it work", without steps?

Reference pages don't restate the generated API. They only cover what it can't express, such as call order, semantics and lifecycle. Link to the API for signatures.

Documentation sources live in `docs/`. `website/docs` is a build copy, so don't edit it. CI checks the documentation with Prettier, so run Prettier on the files you change before you push.

### Code

> We are using a monorepo, so you might want to [read about monorepo](https://monorepo.tools/) before jumping into the code.

The code base is full TypeScript using NodeJS, and Vitest for tests. The codebase can seem a bit messy, so start by reading the section [coding style](#coding-style).

When making your changes, remember to check your code by running:

- `bun run ts:check` checks that the code is TS compliant
- `bun run lint` checks that the code respects coding standards (ESLint + Prettier)
- `bun run test:[unit|integration]` runs the test suites for unit tests or integration tests
- `bun run test:all` runs every package's tests in a single Vitest instance, which is the quickest way to check the whole workspace (add `--watch` to keep it running)
- `bun run knip` checks dependencies

Smoke tests for the CLI and Docusaurus plugin run automatically in CI on every pull request (see [`.github/workflows/smoke.yml`](.github/workflows/smoke.yml)). Run them locally with `bun run smoke` (see [Tests](#tests) below).

> Note that `bun run ts:check`, `bun run lint`, `bun run prettier`, `bun run test:unit` and `bun run knip` will be automatically triggered when committing code (see [`.husky/pre-commit`](.husky/pre-commit)).

### Committing changes

This project uses the [conventional commits](https://www.conventionalcommits.org/en/v1.0.0/) format for commit messages, with an emoji prefix provided by [cz-emoji](https://github.com/ngryman/cz-emoji). When you run `git commit`, [commitizen](https://commitizen.github.io/cz-cli/) will be automatically triggered, and you should get some prompts on the terminal that help you write a good commit message.

The available types are configured in the root `package.json` (`config.cz-emoji`), and result in messages such as `✨ feat: add support for X` or `🐛 fix: resolve Y`. The same convention applies to pull request titles, and Danger checks them on every pull request.

### Changesets

Versions and per-package `CHANGELOG.md` files are managed with [changesets](https://github.com/changesets/changesets). A changeset is a small markdown file in `.changeset/` that describes a change and the version bump it deserves.

**When you need one**: any user-facing change to a package in `packages/*` (a fix, a feature, a breaking change). Docs, CI and test-only changes do not need one. Danger posts a warning on pull requests that change `packages/*/src/` without adding a changeset.

To add one, run:

```shell
bun changeset
```

Then:

1. Select the packages you changed.
2. Pick the bump type for each: `patch` for fixes, `minor` for new features, `major` for breaking changes. Dependents are patch-bumped automatically.
3. Write the summary for users of the package, not for maintainers: say what changed and why it matters, not which files you touched.
4. Commit the generated `.changeset/*.md` file with your change.

If your change touches package sources but does not need a release note (for example an internal refactor), ask a maintainer to add the `no-changeset` label to your pull request to silence the warning.

### Trying a pull request build

Every same-repository pull request gets a comment from [pkg.pr.new](https://pkg.pr.new) with install URLs for each public package. To test one in a demo, point every `@graphql-markdown` package at the preview URLs in pnpm `overrides` (in the demo's `pnpm-workspace.yaml`) so they resolve together, for example:

```yaml
overrides:
  "@graphql-markdown/core": https://pkg.pr.new/graphql-markdown/graphql-markdown/@graphql-markdown/core@<pr-number>
```

## Coding style

> You will certainly find awkward constructions and patterns, and you should feel free to improve the existing code.

### Code structure

The project follows a monorepo architecture with the following key packages:

Core packages:

- `core` - Main documentation generation engine
- `docusaurus` - Official Docusaurus plugin
- `cli` - Command line interface
- `types` - Shared TypeScript types

Support packages:

- `utils` - Common utilities
- `graphql` - Schema loading and parsing
- `logger` - Logging functionality
- `printer-legacy` - Legacy markdown generation
- `formatters` - Framework presets (Docusaurus, Starlight, MkDocs, Hugo, mdBook, Fumadocs, Vocs, DocFX)
- `diff` - Schema diffing (optional)
- `diff-git` - Git history of schema files for the changelog `git` source, and comparison with a git revision (optional)
- `diff-inspector` - GraphQL Inspector based schema diffing (optional)
- `changelog` - Schema changelog (optional)
- `helpers` - Directive helpers (optional)

Tooling:

- `tooling-config` - Shared ESLint, Prettier, TypeScript, Vitest, Stryker, TypeDoc and Husky configuration, plus the build and publish scripts

Each package contains:

```text
package/
├── src/         # Source code
├── tests/       # Unit and integration test files
├── docs/        # API documentation
└── package.json # Package manifest
```

> Not every package has all of them: `types` ships types only (no `tests/` nor `docs/`), and `tooling-config` holds shared configuration instead of a `src/`.

In `@graphql-markdown/core`, `@graphql-markdown/utils` and `@graphql-markdown/diff`, a new file is private: only the paths listed in the `exports` map of its `package.json` can be imported. To make a file public, copy an existing entry there, including its `types`, and change the file name; then run `bun run test:packaging`. A published path must keep working: if you move the file later, keep the old path as a deprecated alias. The `./*` entry of `@graphql-markdown/diff` is the one exception: its published versions resolve any subpath to the package root, so it must stay, and must keep pointing there.

End-to-end (smoke) tests live outside packages in a top-level directory:

```text
tests/e2e/
├── __data__/           # Shared fixtures (schemas, markdown, shared config options)
├── helpers/            # Shared test helpers (CLI runner, Docusaurus test webpack plugin)
├── cli/                # CLI-specific specs, Vitest config, and fixture data
│   ├── __data__/
│   ├── specs/
│   ├── vitest.config.mjs
│   └── vitest.setup.mjs
└── docusaurus/         # Docusaurus-specific specs, Vitest config, and fixture data
    ├── __data__/
    ├── specs/
    ├── vitest.config.mjs
    └── vitest.setup.mjs
```

### Dependencies

As a rule of thumb, try to avoid adding external packages unless you have a really good reason.

For example, it is very tempting to use `lodash`, but usually developers only need one or two functions from it. In many cases, this can be replaced by a custom function, but if you cannot, then always prefer individual packages, e.g. `lodash.get`.

When choosing an external package, always look at the following:

- Is it maintained? last release, last commit, last reply to an issue
- What is the size? The smaller the better
- How many dependencies? the lesser the merrier

### Tests

There are a lot of ways to test your code, and you should always add tests when making changes to the code.

There are 3 types of tests used in this project, all based on [Vitest](https://vitest.dev/):

- `unit` for testing individual units of code (class methods and functions). This is where most tests belong, in the `tests/unit` folder of the package you changed.

  > You should always mock external calls (see [Vitest mocking](https://vitest.dev/guide/mocking)).

- `integration` for testing how the modules of a package work together. Unit and integration tests live side by side in each package, under `tests/unit` and `tests/integration`.

  > If your tests interact with the filesystem, then you should make use of file system mocking with `memfs`.

- `smoke` (aka `e2e`) for testing the whole plugin behaviour. If your changes affect the CLI or options, then you will need to update those tests. Smoke tests live in `tests/e2e/` and are split by package (`cli/` and `docusaurus/`). Shared fixtures and helpers are in `tests/e2e/__data__/` and `tests/e2e/helpers/` (CLI runner and the Docusaurus test webpack plugin).

  > The tests scaffold throwaway CLI/Docusaurus projects and run automatically in CI on every pull request (see [`.github/workflows/smoke.yml`](.github/workflows/smoke.yml)). To reproduce a run locally, use the bundled script:
  >
  > ```shell
  > bun run smoke
  > ```
  >
  > Run it with no arguments for an interactive menu (CLI, Docusaurus 2, Docusaurus 3, or all), or pass a target non-interactively:
  >
  > ```shell
  > bun run smoke -- cli
  > bun run smoke -- docusaurus2
  > bun run smoke -- docusaurus3
  > bun run smoke -- all
  > ```
  >
  > A second argument selects the GraphQL major version to install (`16` or `17`, default `16`), and applies to every suite, including `all`:
  >
  > ```shell
  > bun run smoke -- all 17
  > ```
  >
  > The script builds and packs the workspace once, then scaffolds each selected suite into its own throwaway project under a fresh scratch directory (printed at the end of the run — left in place for debugging, not auto-removed). Must be run from the repository root; `REPO_ROOT` can be overridden if needed.

#### Test configuration

Every package's `vitest.config.mjs` is a thin wrapper around `createPackageConfig` in [`packages/tooling-config/vitest/base.mjs`](packages/tooling-config/vitest/base.mjs) — change shared test behaviour there rather than in a package.

Two settings in it are load-bearing for how fast the suite runs:

- tests run on Vitest's `threads` pool, which is safe because every package tests plain Node code with no native addon and no `process.chdir`. If you add a test that needs a real child process, override `pool` in that package's config rather than in the shared base;
- `isolate` stays `true`, deliberately. Turning it off saves ~160ms across the workspace (1.82s → 1.66s), and in exchange `printer-legacy` fails nondeterministically — four identical runs produced 35, 46, 41 and 5 failures, since which test files share a worker changes between runs. The other nine packages are already clean. The coupling is the `Printer` class's mutable static state, which only `printer.test.ts` resets, plus a few `vi.mock` factories that replace a module's whole surface instead of spreading `importOriginal()`. Both are worth fixing so tests do not depend on each other, but not in pursuit of 160ms.

`test:ci` shuffles file order (`--sequence.shuffle`) to catch tests that depend on running after another file. If a test only passes in a particular order, fix the test rather than the flag.

#### Mutation testing

The project uses [Stryker Mutator](https://stryker-mutator.io/docs/stryker-js/introduction/) for mutation testing against unit tests. The purpose is to ensure that unit tests can capture changes in the code, i.e. not just "always pass".

As a contributor, you do not need to do anything. However, if the mutation testing score falls below a certain threshold when running mutation tests against your PR, this likely means that you need to improve your tests (even if the test coverage is good).

Mutation testing can be run locally with the command:

```shell
bun run stryker
```

A mutant is a small deliberate change of the code that the tests should catch. On a pull request, CI uses Stryker's [incremental mode](https://stryker-mutator.io/docs/stryker-js/incremental/): it reuses the results of an earlier run and only tests the mutants affected by your change. Changing something Stryker cannot track, such as a test helper, the setup of a test file, a test table or a dependency, tests every mutant again, which takes much longer.

CI splits a slow package (currently `changelog`) into parallel jobs called shards, and one more job, `Mutation tests package <name>`, puts their results together and checks the score. If a shard is red, read its log first. If only the score job is red, the score is too low or a result is missing. "Re-run all jobs" tests everything again, whereas "Re-run failed jobs" after a low score only computes the same score.

A reused result can be outdated when a change in one source file alters what the tests detect in another one, and it can stay so for as long as the pull request is open. Re-running all jobs of the Mutation Test workflow on GitHub tests every mutant again. This needs write access to the repository. Without it, ask a maintainer, or run `bun run stryker` locally, which always tests every mutant. After the merge, the weekly run on `main` tests everything.

You can read more about [mutation testing here](https://stryker-mutator.io/docs/).

#### Performance benchmarks

Benchmarks live next to the tests, in `packages/<name>/tests/bench/*.bench.ts`, and use the Vitest 5 `bench` fixture. They are run on every pull request by [CodSpeed](https://codspeed.io/graphql-markdown/graphql-markdown) (see [`.github/workflows/codspeed.yml`](.github/workflows/codspeed.yml)), which reports any performance change as a PR comment.

Benchmarks can be run locally with the command:

```shell
bun run bench
```

### Build documentation

> The documentation is automatically generated and published when a new release is created.

You can build the documentation locally with the command (run from the repository root):

```shell
./website/scripts/build-docs.sh /tmp/graphql-markdown-docs-build
```

On a pull request, the **Docs Gate** check runs this build in its **Build docs site** job when the documentation, the website, the packages or `.github/` change (see [`.github/workflows/docs-build.yml`](.github/workflows/docs-build.yml)); otherwise the job is skipped, which counts as passed. A broken link or anchor fails the check. The job log names the page and the link: fix it and push again.

You can then serve the built site locally:

```shell
cd website && npm run serve
```

### API Documentation

Generate API documentation for packages:

```shell
# Generate docs for all packages
bun run docs
```

The generated documentation will be available in each package's `docs/` directory.

### Publishing Packages

> **Important**: This section is for maintainers with npm publish access.

The monorepo uses `workspace:^` protocol for inter-package dependencies. These must be resolved to actual version numbers before publishing to npm.

**⚠️ Never use `npm publish` directly from a package directory** - it will publish unresolved `workspace:^` dependencies, breaking the package for users.

#### Preparing a release

> **Important**: This section is for maintainers.

1. From an up-to-date `main`, run:

   ```shell
   bun run release:version
   ```

   This plans the scaffolder template ranges, runs `changeset version` (which consumes the changesets, bumps the package versions and writes each package `CHANGELOG.md`), applies the template ranges, syncs `jsr.json` and refreshes the lockfile.

2. Review the diff: versions, changelog entries, template ranges and lockfile.
3. Open a pull request titled `🔖 release 1.x.y` and merge it.
4. Publish the project GitHub Release. The notes can be drawn from the new package `CHANGELOG.md` entries.
5. Publishing the release triggers CI, which publishes to npm and then to JSR (see [Automated publishing on release](#automated-publishing-on-release)).
6. Once the release is on npm, record its import paths: from an up-to-date `main`, run `bun run released-import-paths:update` (it needs network access to the npm registry), then open a pull request with the updated `tests/ci/released-import-paths.json`. From then on, `bun run test:packaging` fails if a change breaks one of these paths. In that case, keep the old path as a deprecated alias in the package's `exports`; do not edit the JSON file.

#### Correct Publishing Process

1. **Build all packages first**:

```shell
bun run build
```

1. **Use the publish script** (recommended):

```shell
# Single package
node packages/tooling-config/scripts/publish-release.mts <package-name>
node packages/tooling-config/scripts/publish-release.mts --dry-run <package-name>

# All packages for a release, in dependency order
node packages/tooling-config/scripts/publish-release.mts
node packages/tooling-config/scripts/publish-release.mts --dry-run
```

1. **Or manually with bun pack + npm publish tarball**:

```shell
cd packages/<package-name>
bun pm pack                    # Creates tarball with resolved deps
npm publish <tarball.tgz> --access public
```

The publish script will:

- Pack with `bun pm pack` (resolves `workspace:^` to versions)
- Verify no `workspace:` references remain in the tarball
- Publish using the tarball (not from directory)
- Publish in dependency order, skipping any version already live on npm
- Prompt for confirmation before publishing, unless run with `--yes`/`-y` or without a TTY (as in CI)

Use `--dry-run` to review the publish plan and validate the tarball flow without publishing anything.

#### Dependency Order for Publishing

Packages are published in dependency order, computed by [`getBuildSequence()`](packages/tooling-config/scripts/build-packages.mts) and reused directly by [`publish-release.mts`](packages/tooling-config/scripts/publish-release.mts) — adding a package needs no separate list, only correct `dependencies`/`peerDependencies` in its `package.json`. As of this writing that order is:

1. `types` (no internal deps)
2. `utils`, `telemetry`
3. `logger`, `graphql`
4. `helpers`, `diff`
5. `diff-inspector`, `diff-git`
6. `changelog`
7. `formatters`
8. `printer-legacy`
9. `core`
10. `cli`
11. `docusaurus`

This snapshot is for orientation only; treat `getBuildSequence()` as authoritative if the two ever disagree.

#### Publishing to JSR

The thirteen packages with a `packages/<pkg>/jsr.json` (`types`, `utils`, `logger`, `graphql`, `helpers`, `diff`, `diff-inspector`, `changelog`, `diff-git`, `formatters`, `printer-legacy`, `core`, `telemetry`) are also published to [JSR](https://jsr.io) as `@graphql-markdown/<pkg>`. `cli`, `docusaurus`, `scaffolder` and `nuxt-theme` stay npm-only.

The JSR phase of `publish-release.mts` runs only after all npm publishes succeed (in CI it is a separate `publish-jsr` job that `needs` the npm job), in the same dependency order, and skips versions already on JSR (checked directly against `https://jsr.io/@graphql-markdown/<pkg>/meta.json`). It runs the pinned, locally installed `jsr publish` (a `devDependency` of `tooling-config`, no network install) with the Deno runtime it needs pinned the same way (the exact-version `deno` npm package, passed to jsr via `DENO_BIN_PATH`, so nothing is downloaded from dl.deno.land) from each package directory, and stops at the first failure. With `--dry-run`, the JSR part is a single `deno publish --dry-run --allow-dirty` over a temporary root `deno.json` workspace listing the JSR packages, so sibling versions that are not on JSR yet resolve locally; it refuses to run if a root `deno.json` or `deno.jsonc` already exists. A real publish with JSR in scope (`--registry jsr` or `all`) aborts before the npm phase if the working tree has uncommitted changes, because `jsr publish` refuses a dirty tree. Use `--registry npm|jsr|all` (default `all`) to publish to one registry only, e.g. to re-run JSR alone:

```shell
node packages/tooling-config/scripts/publish-release.mts --registry jsr --dry-run
```

One-time setup per package on jsr.io (required for tokenless OIDC publishing):

1. Create the package under the `@graphql-markdown` scope.
2. In the package **Settings**, link the GitHub repository `graphql-markdown/graphql-markdown`.

The derived fields of each `jsr.json` (`name`, `version`, `license` and the import version ranges) and core's `src/version.ts` are generated from the `package.json` files by `bun run jsr:sync`, which also writes the Deno version ranges of optional dependencies in `src/optional-dependencies.ts` (core, utils); run it after bumping versions. `bun run jsr:check` fails CI when they are out of date. `exports`, `publish` and the list of `imports` keys stay hand-written. JSR import maps cannot express `||` ranges, so `graphql` is overridden to `^17.0.0`.

#### Automated publishing on release

Pushing a GitHub Release (`release: published`) runs [`.github/workflows/publish.yml`](.github/workflows/publish.yml), which publishes every publishable package to npm via [npm's OIDC trusted publishing](https://github.blog/changelog/2025-07-31-npm-trusted-publishing-with-oidc-is-generally-available/) — no `NPM_TOKEN` secret involved. The workflow always runs `publish-release.mts --dry-run` first as a rehearsal of both npm and JSR, then the real npm publish in the `publish-npm` job, gated behind the `npm-publish` GitHub Environment (required reviewer approval). JSR publishing runs in a separate `publish-jsr` job that starts only after `publish-npm` succeeds, gated behind a `jsr-publish` GitHub Environment. Create `jsr-publish` in the repository settings (Settings > Environments) with the same required reviewers as `npm-publish`. `workflow_dispatch` has a `registry` input: `registry=jsr` skips the npm job and re-runs the JSR job alone, `registry=npm` skips JSR.

### Troubleshooting

Common issues:

- **Type errors**: Check `tsconfig.json` in the affected package
- **Test failures**: Use the `--reporter=verbose` flag with Vitest for details
- **Dependency issues**: Clean install with `bun ci`

For other issues, please check existing GitHub issues or create a new one.
