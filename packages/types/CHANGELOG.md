# Changelog

Versions of `@graphql-markdown/types`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 1.20.0

### Minor Changes

- [#3895](https://github.com/graphql-markdown/graphql-markdown/pull/3895) [`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998) - Add a command to print the resolved configuration of a GraphQL Config project. `gqlmd config show [--id <id>] [--format inspect|json|yaml|mjs]` prints the configuration after defaults and overrides are applied. It accepts the same override flags as `graphql-to-doc`.
  
  ```shell
  gqlmd config show --format json
  ```
  
  `graphql-to-doc` gets a `--print-config` flag and a `--format` option. In Docusaurus, run it as `npx docusaurus graphql-to-doc --print-config --format json`. In `json`, `yaml` and `mjs` output, functions (hooks, loaders) appear as `"[Function name]"` and symbols as `"[Symbol description]"`, while adapters and other class instances print their fields. The printed `json`, `yaml` and `mjs` all show the same resolved options, and none of them is a GraphQL Config file you can reuse as is. Secrets are masked in every format: URL credentials, query values and fragments, header values, and values under keys such as `token`, `authorization`, `auth`, `bearer`, `apiKey`, `privateKey`, `passphrase`, `jwt`, `key`, `password`, `secret`, `cookie` or `credential` print as `***`.
  
  `--config` is deprecated. It still works but logs a warning. Use `--print-config` (Docusaurus) or `gqlmd config show` instead.
  
  ```diff
  - gqlmd graphql-to-doc --config
  + gqlmd config show
  ```
  
  ```diff
  - npx docusaurus graphql-to-doc --config
  + npx docusaurus graphql-to-doc --print-config --format json
  ```
  
  Printing the configuration no longer sends telemetry.
  
  Fix: an unknown option under `docusaurus graphql-to-doc` now reports `unknown option` instead of crashing with a `TypeError`.
  
  See the [settings reference](https://graphql-markdown.dev/docs/reference/settings#--print-config).

- [#3799](https://github.com/graphql-markdown/graphql-markdown/pull/3799) [`77c1e3f`](https://github.com/graphql-markdown/graphql-markdown/commit/77c1e3f8c2ff3bf08cf66f5d842e32bc9461d9e5) - Added the create-only `from` field: the docs generator a project migrated from with `create-graphql-markdown-docs --from <tool>`.

- [#3831](https://github.com/graphql-markdown/graphql-markdown/pull/3831) [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249) - Output adapters can now provide an optional `removeFile(filePath)` to delete a page they wrote earlier. The built-in file system adapter implements it, and existing custom adapters keep working without it.

- [#3836](https://github.com/graphql-markdown/graphql-markdown/pull/3836) [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa) - Add the `watch`, `watchInterval` and `watchClean` options to `CliOptions`.

### Patch Changes

- [#3882](https://github.com/graphql-markdown/graphql-markdown/pull/3882) [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892) - The schema reference folder warning is logged once per run instead of twice, and the success message separates several schema locations with a comma and a space.

- [#3812](https://github.com/graphql-markdown/graphql-markdown/pull/3812) [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541) - Give each project its own private default `tmpDir`, in the user cache folder instead of the shared OS temp folder.
  
  Default location changed: the schema reference now lives in `<user cache folder>/graphql-markdown/diff/<id>`, where `<id>` is derived from the output folder. The first run after upgrading regenerates once. CI jobs that cached `/tmp/@graphql-markdown/docusaurus` should cache the new path or set `tmpDir`.

- [#3812](https://github.com/graphql-markdown/graphql-markdown/pull/3812) [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541) - Write the schema reference atomically, and check the default reference folder (real directory, owned by the user, not writable by others) before using it. When the check fails the schema is treated as changed. A folder set with `tmpDir` is never checked.

- [#3802](https://github.com/graphql-markdown/graphql-markdown/pull/3802) [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7) - Add `updateSchemaReference`, which refreshes the stored schema copy or hash after a successful generation.

- [#3811](https://github.com/graphql-markdown/graphql-markdown/pull/3811) [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2) - Formatters can export `transformRenderedPage` to rewrite a page in memory before it is written. The `mdx`, `mkdocs`, `mdbook`, `yard` and `docfx` presets now use it for their link rewriting, `uid` rewriting and YARD conversion instead of reading every page back and writing it a second time, which halves the writes for these presets.
  
  ⚠️ Breaking change: `mdx`, `mkdocs`, `mdbook` and `yard` no longer export `afterRenderTypeEntitiesHook`, and the `docfx` one no longer rewrites the page (it only maintains `toc.yml`); a custom formatter that re-exported them should export `transformRenderedPage` instead.

- [#3818](https://github.com/graphql-markdown/graphql-markdown/pull/3818) [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5) - `groupByDirective` now accepts the `@directive(field|=fallback)` string in configuration files and framework options, not only on the command line. An invalid string now fails with an error instead of being ignored.

## 1.19.1

### Patch Changes

- [#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782) [`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6) - The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.

## 1.19.0

### Minor Changes

- [#3649](https://github.com/graphql-markdown/graphql-markdown/pull/3649) [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158) - **⚠️ Breaking change:** remove the configuration options `customDirective` (deprecated in [1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0)) and `mdxParser` (deprecated in [1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0)). Configurations that still set them now fail with an unsupported setting error. Use `decorators` and `formatter` instead, as shown in [Upgrade to 1.44](https://graphql-markdown.dev/docs/guides/upgrade-1-44).
  
  - **`customDirective`**:
    - Removed deprecated `customDirective` setting from configuration and CLI options; use `decorators` instead.
    - Removed custom directive type definitions (`CustomDirective`, `CustomDirectiveMap`, `CustomDirectiveMapItem`, `CustomDirectiveOptions`, `CustomDirectiveFunction`, `CustomDirectiveResolver`) from `@graphql-markdown/types`.
    - Removed custom directive helpers (`isCustomDirective`, `getCustomDirectiveOptions`, `getCustomDirectives`, `getConstDirectiveMap`, `WILDCARD_DIRECTIVE`) from `@graphql-markdown/graphql`.
    - Removed `buildCustomDirectiveDecorators` from `@graphql-markdown/printer-legacy`.
    - Removed `PageSections.customDirectives` from `@graphql-markdown/types`, and the reserved section names `customDirectives`, `customDirective:description` and `customDirective:tags` from `@graphql-markdown/printer-legacy`.
    - Removed `customDirective` telemetry sanitization rules from `@graphql-markdown/telemetry`.
    - Updated doc comments in `@graphql-markdown/helpers` to drop `customDirective` references.
  - **`mdxParser`**:
    - Removed deprecated `mdxParser` option and `--mdxParser` CLI flag; use `formatter` instead.
    - Removed `mdxParser` from `ConfigOptions` and `CliOptions` in `@graphql-markdown/types`.
    - Removed `mdxParser` telemetry sanitization rules from `@graphql-markdown/telemetry`.
    - Updated doc comments in `@graphql-markdown/formatters` to reference `formatter` instead of `mdxParser`.

### Patch Changes

- [#3664](https://github.com/graphql-markdown/graphql-markdown/pull/3664) [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8) - Formatter functions exported next to a spread preset (`{ ...preset, formatMDXBadge }`) now override the ones built by the preset's `createMDXFormatter`. `formatMDXPermalink` now receives the generator `meta`, so spread Docusaurus presets keep version-aware permalinks.

## 1.18.0

### Minor Changes

- [#3601](https://github.com/graphql-markdown/graphql-markdown/pull/3601) [`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c) - Add the optional `formatMDXTitle` formatter function to print a visible page title after the front matter, for frameworks that do not render the front matter `title`. The DocFX preset uses it to print a `# Title` heading, so generated DocFX pages are no longer missing their title. The title is printed in a new `title` page section, after the front matter whatever the `frontMatter` option, so `print:beforeComposePageType` handlers can change or remove it. `title` is therefore a reserved section id: a decorator with the id `title` is now rejected like the other built-in section ids.

## 1.17.1 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

- 📦 **`@graphql-markdown/types`**: type declarations are shipped from `dist` and the `src` folder is no longer in the npm package. The package no longer depends on `graphql-config` ([#3486](https://github.com/graphql-markdown/graphql-markdown/pull/3486)).

## 1.17.0 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

## 1.16.1 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 1.16.0 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

## 1.15.0 - 2026-09-17

Released in [GraphQL-Markdown 1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0).

## 1.14.0 - 2026-09-04

Released in [GraphQL-Markdown 1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0).

## 1.13.2 - 2026-08-30

Released in [GraphQL-Markdown 1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2).

## 1.13.1 - 2026-08-20

Released in [GraphQL-Markdown 1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1).

## 1.13.0 - 2026-05-31

Released in [GraphQL-Markdown 1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0).

## 1.12.0 - 2026-04-10

Released in [GraphQL-Markdown 1.34.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.34.0).

- `@graphql-markdown/types` promoted from `devDependencies` -> `dependencies` across all packages.
