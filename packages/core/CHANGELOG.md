# Changelog

Versions of `@graphql-markdown/core`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 1.29.0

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

- [#3828](https://github.com/graphql-markdown/graphql-markdown/pull/3828) [`f0fc4ee`](https://github.com/graphql-markdown/graphql-markdown/commit/f0fc4ee3396c2e4001675dfb5efed91d73797ce2) - Warn when a GraphQL Config `schema` lists several pointers but only the first can be used, and expose the resolved config file path through `getConfigFilepath()`.

- [#3829](https://github.com/graphql-markdown/graphql-markdown/pull/3829) [`d0f194e`](https://github.com/graphql-markdown/graphql-markdown/commit/d0f194e9f8a5a4976eb0d06153b2cc9cbe72ae0e) - `diffMethod` now gates generation: with `SCHEMA-DIFF` or `SCHEMA-HASH`, an unchanged schema skips generation when the output folder already contains files, and logs `No changes detected in schema "...": documentation not regenerated. Use --force to regenerate.` The reference is saved after each successful generation only. A custom `outputAdapter` is never skipped, and `--force`, `FORCE` and `NONE` always regenerate.
  
  `generateDocFromSchema` now resolves with a `GenerationOutcome` (`pages`, `noSchema`, `postError`, `skipped`), exported as a type.
  
  ⚠️ Breaking change: with `SCHEMA-DIFF` or `SCHEMA-HASH`, an unchanged schema now skips generation. After a settings-only change (formatter, hierarchy...), run with `--force`. Existing saved hashes also change once (see `@graphql-markdown/diff`), so the first run after upgrading regenerates.

- [#3851](https://github.com/graphql-markdown/graphql-markdown/pull/3851) [`9ada295`](https://github.com/graphql-markdown/graphql-markdown/commit/9ada295fdc8ece466dc9604318183e9ca10f9333) - Remove the unused `WORD_BOUNDARY`, `CASE_TRANSITION`, `LETTER_DIGIT_TRANSITION`, `DIGIT_LETTER_TRANSITION` and `NUMERIC_PREFIX` regexes from `PATTERNS` (`@graphql-markdown/core/const/patterns`, exported on JSR only). Nothing in the packages used them.
  
  ⚠️ Breaking change: code importing one of these keys must define its own regex, for example `const NUMERIC_PREFIX = /^\d{2}-/;`.

- [#3832](https://github.com/graphql-markdown/graphql-markdown/pull/3832) [`b179d6e`](https://github.com/graphql-markdown/graphql-markdown/commit/b179d6e06090f8d2a9113a2717cfd1d11462ef86) - Add watch-mode building blocks: input classification, file watcher, run scheduler, remote schema poller and config fingerprint (used by the upcoming `--watch`).

- [#3836](https://github.com/graphql-markdown/graphql-markdown/pull/3836) [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa) - Export `startWatchSession`, the engine behind watch mode: it runs the generation, then reruns it through a staging output adapter when local files change or a remote schema (polled) changes, skipping runs where neither the schema nor the settings changed. Also exports `createFileWatcher`, `createScheduler`, `DEFAULT_POLL_INTERVAL_SEC` and `MIN_POLL_INTERVAL_SEC`.

- [#3795](https://github.com/graphql-markdown/graphql-markdown/pull/3795) [`2dadb3e`](https://github.com/graphql-markdown/graphql-markdown/commit/2dadb3e614b25e4ddf1875700c4210080340f323) - `beforeRenderTypeEntitiesHook` is now called before each type or operation page is rendered. It receives the type in `event.data.type`, and `event.preventDefault()` skips the page. Nothing is written for a skipped page, including its folder and category files.

- [#3885](https://github.com/graphql-markdown/graphql-markdown/pull/3885) [`11fedc1`](https://github.com/graphql-markdown/graphql-markdown/commit/11fedc1b69472fdadf67acf1a209633e21efc93a) - ⚠️ Breaking change: generation now fails when the configured `formatter` module cannot be loaded, instead of logging a warning and falling back to the default formatter.

### Patch Changes

- [#3800](https://github.com/graphql-markdown/graphql-markdown/pull/3800) [`1aa0112`](https://github.com/graphql-markdown/graphql-markdown/commit/1aa01129c83e0f74edfff9b35b3ab7b3ba067960) - Generate each category's index metafile (`_category_.yml`, `_index.md`, …) once per folder instead of once for every type in it, which removes redundant concurrent writes of the same file on large schemas.

- [#3882](https://github.com/graphql-markdown/graphql-markdown/pull/3882) [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892) - The schema reference folder warning is logged once per run instead of twice, and the success message separates several schema locations with a comma and a space.

- [#3831](https://github.com/graphql-markdown/graphql-markdown/pull/3831) [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249) - Internal: `generateDocFromSchema` accepts an already loaded schema, skipping the schema load while still emitting the load events.

- [#3812](https://github.com/graphql-markdown/graphql-markdown/pull/3812) [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541) - Give each project its own private default `tmpDir`, in the user cache folder instead of the shared OS temp folder.
  
  Default location changed: the schema reference now lives in `<user cache folder>/graphql-markdown/diff/<id>`, where `<id>` is derived from the output folder. The first run after upgrading regenerates once. CI jobs that cached `/tmp/@graphql-markdown/docusaurus` should cache the new path or set `tmpDir`.

- [#3802](https://github.com/graphql-markdown/graphql-markdown/pull/3802) [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7) - Fix `diffMethod`: the stored schema reference is now refreshed after each successful generation, so an unchanged schema is skipped again after it changed once. Previously, every run after the first schema change regenerated the documentation.

- [#3900](https://github.com/graphql-markdown/graphql-markdown/pull/3900) [`c1bed1a`](https://github.com/graphql-markdown/graphql-markdown/commit/c1bed1a9f68681f6c0831e3d88c8d6c72b0e9d52) - Fix: a typo in the `hierarchy` or `deprecated` option now fails with a clear error instead of silently using the default.
  
  ```text
  Error: Invalid "hierarchy" value "entty": expected api, entity or flat.
  ```

- [#3789](https://github.com/graphql-markdown/graphql-markdown/pull/3789) [`f553fdb`](https://github.com/graphql-markdown/graphql-markdown/commit/f553fdbda1f0e4d3226930e69a87df92235696a7) - GraphQL-Markdown now loads every schema source when `.graphqlrc` lists several (it used to load only the first):
  
  ```yaml
  schema:
    - ./schema/*.graphql
    - ./extra.graphql
  ```

- [#3808](https://github.com/graphql-markdown/graphql-markdown/pull/3808) [`b9b5fe7`](https://github.com/graphql-markdown/graphql-markdown/commit/b9b5fe780e86462c2015640b681de3f1acf1a764) - Write at most 32 pages to the output destination at a time, instead of every page of the schema at once, so large schemas no longer open thousands of files or send thousands of concurrent requests to a custom output adapter. Set `GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES` to change the limit.

- [#3893](https://github.com/graphql-markdown/graphql-markdown/pull/3893) [`5a630c8`](https://github.com/graphql-markdown/graphql-markdown/commit/5a630c89ac0141598d811f8674fd4a80a9e6145a) - The `afterRenderTypeEntitiesHook` export of the `mdx`, `mkdocs`, `mdbook` and `yard` presets works again, as a deprecated alias of `transformRenderedPage` that logs a warning once. Custom formatters re-exporting it keep working; core skips the alias when the module also exports a `transformRenderedPage`, so pages are not transformed twice.

- [#3811](https://github.com/graphql-markdown/graphql-markdown/pull/3811) [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2) - Formatters can export `transformRenderedPage` to rewrite a page in memory before it is written. The `mdx`, `mkdocs`, `mdbook`, `yard` and `docfx` presets now use it for their link rewriting, `uid` rewriting and YARD conversion instead of reading every page back and writing it a second time, which halves the writes for these presets.
  
  ⚠️ Breaking change: `mdx`, `mkdocs`, `mdbook` and `yard` no longer export `afterRenderTypeEntitiesHook`, and the `docfx` one no longer rewrites the page (it only maintains `toc.yml`); a custom formatter that re-exported them should export `transformRenderedPage` instead.

- [#3818](https://github.com/graphql-markdown/graphql-markdown/pull/3818) [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5) - `groupByDirective` now accepts the `@directive(field|=fallback)` string in configuration files and framework options, not only on the command line. An invalid string now fails with an error instead of being ignored.

- [#3879](https://github.com/graphql-markdown/graphql-markdown/pull/3879) [`348549d`](https://github.com/graphql-markdown/graphql-markdown/commit/348549d3493f646f7cc793f9edbe29e3bff19742) - Watch mode no longer claims to honour `Retry-After`: the remote loader does not expose response headers, so polling only backs off exponentially (up to 5 minutes, or the interval if longer). The unused `retryAfterSec` handling is removed.

- [#3881](https://github.com/graphql-markdown/graphql-markdown/pull/3881) [`5bbdbaa`](https://github.com/graphql-markdown/graphql-markdown/commit/5bbdbaae40dd396c69b3fb8e30e131c9707b89ac) - Watch mode now masks credentials, query strings and fragments of remote schema URLs in every log message, including loader errors.
- Updated dependencies [[`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998), [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`f553fdb`](https://github.com/graphql-markdown/graphql-markdown/commit/f553fdbda1f0e4d3226930e69a87df92235696a7), [`d0f194e`](https://github.com/graphql-markdown/graphql-markdown/commit/d0f194e9f8a5a4976eb0d06153b2cc9cbe72ae0e), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2), [`85a6c07`](https://github.com/graphql-markdown/graphql-markdown/commit/85a6c07ce1c7f5565e1f4f95f12f4688a325d47c), [`b40bf63`](https://github.com/graphql-markdown/graphql-markdown/commit/b40bf631e81d401ce7ed618c1bb0ef5fbfe51bab), [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5), [`1feb6a0`](https://github.com/graphql-markdown/graphql-markdown/commit/1feb6a0e24d621993ee7a4955c057e53d69facf4), [`9febdd1`](https://github.com/graphql-markdown/graphql-markdown/commit/9febdd176fcda9ed11fdcda96fc1d97ed619396d), [`c331db0`](https://github.com/graphql-markdown/graphql-markdown/commit/c331db0976ec94dc2b98373da45970095ea8d4f7), [`216db33`](https://github.com/graphql-markdown/graphql-markdown/commit/216db33c1aff7cbc8e3ee68a5d1d7bea67b3ecad), [`85a6c07`](https://github.com/graphql-markdown/graphql-markdown/commit/85a6c07ce1c7f5565e1f4f95f12f4688a325d47c), [`85a6c07`](https://github.com/graphql-markdown/graphql-markdown/commit/85a6c07ce1c7f5565e1f4f95f12f4688a325d47c), [`77c1e3f`](https://github.com/graphql-markdown/graphql-markdown/commit/77c1e3f8c2ff3bf08cf66f5d842e32bc9461d9e5), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`bec41b0`](https://github.com/graphql-markdown/graphql-markdown/commit/bec41b04646df6ad5827ac06c3b098ca00c1dae0), [`38328d6`](https://github.com/graphql-markdown/graphql-markdown/commit/38328d6141a730991a0781f038e4d14c41b7c24c), [`e00513f`](https://github.com/graphql-markdown/graphql-markdown/commit/e00513f262bc276fdf61b8f6655ae22ea6dfa23d), [`cb93ee4`](https://github.com/graphql-markdown/graphql-markdown/commit/cb93ee42e78a77c21f96d38aed2f1264025b5bf3), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`5219a42`](https://github.com/graphql-markdown/graphql-markdown/commit/5219a4280291b54681a6202d293f53626d064e8c)]:
  - @graphql-markdown/types@1.20.0
  - @graphql-markdown/telemetry@0.3.0
  - @graphql-markdown/diff@1.2.0
  - @graphql-markdown/graphql@1.4.3
  - @graphql-markdown/helpers@1.2.10
  - @graphql-markdown/utils@1.15.0
  - @graphql-markdown/printer-legacy@1.21.4
  - @graphql-markdown/logger@1.1.9

## 1.28.3

### Patch Changes

- [#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782) [`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6) - The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.
- Updated dependencies [[`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6)]:
  - @graphql-markdown/diff@1.1.28
  - @graphql-markdown/graphql@1.4.2
  - @graphql-markdown/helpers@1.2.9
  - @graphql-markdown/logger@1.1.8
  - @graphql-markdown/printer-legacy@1.21.3
  - @graphql-markdown/telemetry@0.2.4
  - @graphql-markdown/types@1.19.1
  - @graphql-markdown/utils@1.14.6

## 1.28.2

### Patch Changes

- Updated dependencies [[`407542b`](https://github.com/graphql-markdown/graphql-markdown/commit/407542bb9418cf8fa357b9316d5d0e51ca45a979), [`d23b71b`](https://github.com/graphql-markdown/graphql-markdown/commit/d23b71bad8a9c79de4359512535239dad67d1d29), [`a219cb6`](https://github.com/graphql-markdown/graphql-markdown/commit/a219cb6a2a9d8898b8f74b17ca5d9557ad1c1781)]:
  - @graphql-markdown/telemetry@0.2.3
  - @graphql-markdown/printer-legacy@1.21.2

## 1.28.1

### Patch Changes

- [#3708](https://github.com/graphql-markdown/graphql-markdown/pull/3708) [`17df16b`](https://github.com/graphql-markdown/graphql-markdown/commit/17df16b2859d58b9185f15dc838fc9c451ff7558) - Fix `formatter` set in GraphQL Config being ignored by the Docusaurus plugin: its default formatter now applies only when neither GraphQL Config nor the plugin options set one.

- [#3722](https://github.com/graphql-markdown/graphql-markdown/pull/3722) [`076f153`](https://github.com/graphql-markdown/graphql-markdown/commit/076f153f247d53570c808c183b21a865b2594966) - An option set to `undefined`, for example from an unset environment variable, no longer overrides a default or a value set in GraphQL Config. It is now ignored, as if the option were not set.
  
  ```ts
  const config = await buildConfig({
    schema: "./schema.graphql",
    // When DOCS_ROOT is not set, rootPath comes from GraphQL Config or the default
    rootPath: process.env.DOCS_ROOT,
  });
  ```

- [#3717](https://github.com/graphql-markdown/graphql-markdown/pull/3717) [`074bd7c`](https://github.com/graphql-markdown/graphql-markdown/commit/074bd7c388f687c2efb8d928ba9c62732bf581a2) - Relative module paths in the configuration are now resolved from the current working directory, like `rootPath` and `homepage`. This applies to `formatter` (for example `formatter: "./lib/custom-mdx.cjs"`), `loaders` and a custom diff module. They used to be resolved from the installed package folder, so the module failed to load: the default formatter was used, the loader failed, or the diff check was skipped.
  
  `runtimeModuleSpecifier()` in `@graphql-markdown/utils` now returns a relative path as a `file:` URL resolved from `process.cwd()`.
- Updated dependencies [[`1f860eb`](https://github.com/graphql-markdown/graphql-markdown/commit/1f860eb10a3e522f5ccc9718c05efea95df4dc53), [`074bd7c`](https://github.com/graphql-markdown/graphql-markdown/commit/074bd7c388f687c2efb8d928ba9c62732bf581a2), [`7ecbda9`](https://github.com/graphql-markdown/graphql-markdown/commit/7ecbda98f65ac7e7b25485afb93be3bc362bb003)]:
  - @graphql-markdown/printer-legacy@1.21.1
  - @graphql-markdown/helpers@1.2.8
  - @graphql-markdown/utils@1.14.5
  - @graphql-markdown/graphql@1.4.1
  - @graphql-markdown/logger@1.1.7
  - @graphql-markdown/diff@1.1.27

## 1.28.0

### Minor Changes

- [#3683](https://github.com/graphql-markdown/graphql-markdown/pull/3683) [`44025b2`](https://github.com/graphql-markdown/graphql-markdown/commit/44025b22cf6e58244df2a5f05c3d25e6501b7055) - **⚠️ Breaking change:** report an error for unsupported settings in the configuration, including the removed `customDirective` and `mdxParser`, instead of silently ignoring them. See [Upgrade to 1.44](https://graphql-markdown.dev/docs/guides/upgrade-1-44).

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

- [#3685](https://github.com/graphql-markdown/graphql-markdown/pull/3685) [`ae10ee0`](https://github.com/graphql-markdown/graphql-markdown/commit/ae10ee08c6a2df34995b4624401e16b4484fec7d) - Refer to the `formatter` setting, not the removed `mdxParser`, in the error reported when a formatter package fails to load.

- [#3684](https://github.com/graphql-markdown/graphql-markdown/pull/3684) [`ed44989`](https://github.com/graphql-markdown/graphql-markdown/commit/ed449895aeb3a041e20f62395a611627745be31c) - Generate the category index files of nested operation namespaces parent folder first, so custom output adapters and event handlers receive them in order.

- [#3695](https://github.com/graphql-markdown/graphql-markdown/pull/3695) [`bb05fe5`](https://github.com/graphql-markdown/graphql-markdown/commit/bb05fe587c05564de84e8c6bd1e140a3c6bb79d6) - List every unsupported setting in one error, instead of stopping at the first one, and suggest the closest supported setting for likely typos (for example `fromatter` → `formatter`).

- [#3636](https://github.com/graphql-markdown/graphql-markdown/pull/3636) [`20ac5f5`](https://github.com/graphql-markdown/graphql-markdown/commit/20ac5f5e59c465dfd2db2aeb452ab9b0371fc145) - Point documentation links at the reorganized graphql-markdown.dev pages (`/docs/customize/…`, `/docs/guides/…`, `/docs/reference/…`), so the CLI telemetry notice, the custom directive error message and the API reference no longer go through redirects.

- [#3664](https://github.com/graphql-markdown/graphql-markdown/pull/3664) [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8) - Formatter functions exported next to a spread preset (`{ ...preset, formatMDXBadge }`) now override the ones built by the preset's `createMDXFormatter`. `formatMDXPermalink` now receives the generator `meta`, so spread Docusaurus presets keep version-aware permalinks.

- [#3668](https://github.com/graphql-markdown/graphql-markdown/pull/3668) [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c) - Add docsify formatter preset (`@graphql-markdown/formatters/docsify`) and accept `docsify` as a formatter value in CLI telemetry. The scaffolder can wire Docsify projects.

- [#3667](https://github.com/graphql-markdown/graphql-markdown/pull/3667) [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998) - Add zola formatter preset. The scaffolder can wire Zola projects.
- Updated dependencies [[`3ce5fef`](https://github.com/graphql-markdown/graphql-markdown/commit/3ce5fefd46bea700cb694e15b3e783963d979dd9), [`20ac5f5`](https://github.com/graphql-markdown/graphql-markdown/commit/20ac5f5e59c465dfd2db2aeb452ab9b0371fc145), [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8), [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c), [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998), [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158)]:
  - @graphql-markdown/graphql@1.4.0
  - @graphql-markdown/printer-legacy@1.21.0
  - @graphql-markdown/helpers@1.2.7
  - @graphql-markdown/telemetry@0.2.2
  - @graphql-markdown/types@1.19.0
  - @graphql-markdown/diff@1.1.26
  - @graphql-markdown/logger@1.1.6
  - @graphql-markdown/utils@1.14.4

## 1.27.0

### Minor Changes

- [#3601](https://github.com/graphql-markdown/graphql-markdown/pull/3601) [`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c) - Add the optional `formatMDXTitle` formatter function to print a visible page title after the front matter, for frameworks that do not render the front matter `title`. The DocFX preset uses it to print a `# Title` heading, so generated DocFX pages are no longer missing their title. The title is printed in a new `title` page section, after the front matter whatever the `frontMatter` option, so `print:beforeComposePageType` handlers can change or remove it. `title` is therefore a reserved section id: a decorator with the id `title` is now rejected like the other built-in section ids.

### Patch Changes

- Updated dependencies [[`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c), [`96c28b8`](https://github.com/graphql-markdown/graphql-markdown/commit/96c28b8add8c3ef38f5e884baec3b7d02134733c), [`d368bb7`](https://github.com/graphql-markdown/graphql-markdown/commit/d368bb793526bf4f0f408d288e3dbfbf62341c20), [`d368bb7`](https://github.com/graphql-markdown/graphql-markdown/commit/d368bb793526bf4f0f408d288e3dbfbf62341c20), [`510487d`](https://github.com/graphql-markdown/graphql-markdown/commit/510487d9ca9cd7fb206feca9fd45f1f3bbee4d5f), [`9383078`](https://github.com/graphql-markdown/graphql-markdown/commit/93830782bb090c7cfe82004ce09e0a5702868d44), [`f4da8ad`](https://github.com/graphql-markdown/graphql-markdown/commit/f4da8ad30fce5c9e001d082f0580a15968b6fd70)]:
  - @graphql-markdown/types@1.18.0
  - @graphql-markdown/printer-legacy@1.20.0
  - @graphql-markdown/utils@1.14.3
  - @graphql-markdown/graphql@1.3.6
  - @graphql-markdown/diff@1.1.25
  - @graphql-markdown/helpers@1.2.6
  - @graphql-markdown/logger@1.1.5
  - @graphql-markdown/telemetry@0.2.1

## 1.26.1 - 2026-11-15

Released in [GraphQL-Markdown 1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0).

## 1.26.0 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

> **`@graphql-markdown/core` 1.26.0: `ASSET_HOMEPAGE_LOCATION` is now a symbol.** It used to be the path of the default homepage template. It is now a `unique symbol` that means "use the built-in homepage template", and `Options.homepageLocation` is typed `string | symbol`. If your code reads `ASSET_HOMEPAGE_LOCATION` or `homepageLocation` as a file path (for example with `fs.readFile`), check for the symbol first. A string path still loads your own template, and the generated file name is unchanged. The CLI, the Docusaurus plugin and the Nuxt theme need no change ([#3486](https://github.com/graphql-markdown/graphql-markdown/pull/3486)).

deno add jsr:@graphql-markdown/core   # Deno

npx jsr add @graphql-markdown/core    # Node.js

bunx jsr add @graphql-markdown/core   # Bun

## 1.25.0 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

## 1.24.1 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 1.24.0 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

## 1.23.0 - 2026-09-17

Released in [GraphQL-Markdown 1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0).

## 1.22.0 - 2026-09-04

Released in [GraphQL-Markdown 1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0).

## 1.21.2 - 2026-08-30

Released in [GraphQL-Markdown 1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2).

## 1.21.1 - 2026-08-20

Released in [GraphQL-Markdown 1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1).

## 1.21.0 - 2026-05-31

Released in [GraphQL-Markdown 1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0).

## 1.20.0 - 2026-04-10

Released in [GraphQL-Markdown 1.34.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.34.0).

- Event base classes (`CancellableEvent`, `DataEvent`, `DataOutputEvent`) moved from `@graphql-markdown/core` -> `@graphql-markdown/utils`, making them available to downstream consumers.
