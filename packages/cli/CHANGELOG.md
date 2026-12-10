# Changelog

Versions of `@graphql-markdown/cli`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 1.4.0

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

- [#3903](https://github.com/graphql-markdown/graphql-markdown/pull/3903) [`92a2f79`](https://github.com/graphql-markdown/graphql-markdown/commit/92a2f79ddf3fab45c46691870d6d216aee12e38d) - `gqlmd telemetry` now has `enable`, `disable` and `status` subcommands. `gqlmd telemetry --help` lists them, and a typo gets a suggestion. `enable`, `disable` and `status` work as before. An unknown action now fails with commander's `error: unknown command '<action>'` (exit 1) and a suggestion, instead of the former `Unknown action "<action>"` message.
  
  ```bash
  gqlmd telemetry status
  gqlmd telemetry statsu   # error: unknown command 'statsu' (Did you mean status?)
  ```

- [#3836](https://github.com/graphql-markdown/graphql-markdown/pull/3836) [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa) - Add watch mode (development only): `gqlmd graphql-to-doc --watch` regenerates the documentation when the schema changes. Local schema files are watched, remote ones are polled (`--watch-interval <seconds>`, default 60, minimum 20; `github:` pointers at most once a minute), and `--watch-clean` empties the output folder on the first run. Failed runs keep the last good pages, pages of removed types are deleted, and inputs that cannot reload in-process (JS config, formatter or loader modules) restart the command automatically. `--watch-interval` and `--watch-clean` require `--watch`, and `--watch` cannot be combined with `--config`.
  
  `watchGraphQLMarkdown(options, cliOptions, loggerModule, context, { signal, onAfterRun, onRestartRequired })` is exported for programmatic use. See the new [Watch mode guide](https://graphql-markdown.dev/docs/guides/watch-mode).

### Patch Changes

- [#3904](https://github.com/graphql-markdown/graphql-markdown/pull/3904) [`cc01a50`](https://github.com/graphql-markdown/graphql-markdown/commit/cc01a50ff6a0cdf27d3e5061b102365fdb59bbe4) - `gqlmd config show --id <project>` now shows the real error when the GraphQL Config file is broken, instead of `Unknown project "<project>". Known: default.`
  
  ```bash
  gqlmd config show --id admin   # reports the parse error of .graphqlrc.yml
  ```

- [#3902](https://github.com/graphql-markdown/graphql-markdown/pull/3902) [`d9b6153`](https://github.com/graphql-markdown/graphql-markdown/commit/d9b615354835a8b41715de9878c0cc683544e64a) - Under Docusaurus, an invalid flag combination now prints one error line and exits with code 1, instead of an unhandled rejection with a full stack trace.
  
  ```bash
  npx docusaurus graphql-to-doc --watch-clean   # --watch-clean requires --watch.
  ```

- [#3905](https://github.com/graphql-markdown/graphql-markdown/pull/3905) [`518bf18`](https://github.com/graphql-markdown/graphql-markdown/commit/518bf18806571427050acaf6239f49b1492a4ba5) - `gqlmd graphql-to-doc --help` and `gqlmd config show --help` now end with usage examples.

- [#3898](https://github.com/graphql-markdown/graphql-markdown/pull/3898) [`cea2edc`](https://github.com/graphql-markdown/graphql-markdown/commit/cea2edc028e6480d03fc518e03d0d29b495043b5) - Fix: `-h` now shows the command help on `graphql-to-doc` and `gqlmd config show`, instead of being the shorthand of `--homepage`.
  
  `-h <file>` for `--homepage` is deprecated. It still sets the homepage but logs a warning, and will only show help in a future version. Use `--homepage <file>`.
  
  ```diff
  - gqlmd graphql-to-doc -h ./docs/home.md
  + gqlmd graphql-to-doc --homepage ./docs/home.md
  ```

- [#3883](https://github.com/graphql-markdown/graphql-markdown/pull/3883) [`eb3d284`](https://github.com/graphql-markdown/graphql-markdown/commit/eb3d284d489506c1875b9f42b4331001a9f14d20) - `gqlmd --help` now works in a folder without a GraphQL Config file, and `gqlmd --version` prints the version. Before, any `gqlmd` command crashed there with an unhandled `ConfigNotFoundError`.

- [#3880](https://github.com/graphql-markdown/graphql-markdown/pull/3880) [`010fa53`](https://github.com/graphql-markdown/graphql-markdown/commit/010fa53bbd335e5577468aac5ea1bc86083808f4) - `--watch` now exits its process when the first run fails, so the command waits for the next file change and starts again instead of hanging.
- Updated dependencies [[`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998), [`f0fc4ee`](https://github.com/graphql-markdown/graphql-markdown/commit/f0fc4ee3396c2e4001675dfb5efed91d73797ce2), [`d0f194e`](https://github.com/graphql-markdown/graphql-markdown/commit/d0f194e9f8a5a4976eb0d06153b2cc9cbe72ae0e), [`1aa0112`](https://github.com/graphql-markdown/graphql-markdown/commit/1aa01129c83e0f74edfff9b35b3ab7b3ba067960), [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`c1bed1a`](https://github.com/graphql-markdown/graphql-markdown/commit/c1bed1a9f68681f6c0831e3d88c8d6c72b0e9d52), [`9ada295`](https://github.com/graphql-markdown/graphql-markdown/commit/9ada295fdc8ece466dc9604318183e9ca10f9333), [`f553fdb`](https://github.com/graphql-markdown/graphql-markdown/commit/f553fdbda1f0e4d3226930e69a87df92235696a7), [`b179d6e`](https://github.com/graphql-markdown/graphql-markdown/commit/b179d6e06090f8d2a9113a2717cfd1d11462ef86), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`b9b5fe7`](https://github.com/graphql-markdown/graphql-markdown/commit/b9b5fe780e86462c2015640b681de3f1acf1a764), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`2dadb3e`](https://github.com/graphql-markdown/graphql-markdown/commit/2dadb3e614b25e4ddf1875700c4210080340f323), [`11fedc1`](https://github.com/graphql-markdown/graphql-markdown/commit/11fedc1b69472fdadf67acf1a209633e21efc93a), [`5a630c8`](https://github.com/graphql-markdown/graphql-markdown/commit/5a630c89ac0141598d811f8674fd4a80a9e6145a), [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2), [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5), [`348549d`](https://github.com/graphql-markdown/graphql-markdown/commit/348549d3493f646f7cc793f9edbe29e3bff19742), [`77c1e3f`](https://github.com/graphql-markdown/graphql-markdown/commit/77c1e3f8c2ff3bf08cf66f5d842e32bc9461d9e5), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`5bbdbaa`](https://github.com/graphql-markdown/graphql-markdown/commit/5bbdbaae40dd396c69b3fb8e30e131c9707b89ac)]:
  - @graphql-markdown/core@1.29.0
  - @graphql-markdown/types@1.20.0
  - @graphql-markdown/telemetry@0.3.0
  - @graphql-markdown/logger@1.1.9

## 1.3.3

### Patch Changes

- [#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782) [`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6) - The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.
- Updated dependencies [[`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6)]:
  - @graphql-markdown/core@1.28.3
  - @graphql-markdown/logger@1.1.8
  - @graphql-markdown/telemetry@0.2.4
  - @graphql-markdown/types@1.19.1

## 1.3.2

### Patch Changes

- Updated dependencies [[`407542b`](https://github.com/graphql-markdown/graphql-markdown/commit/407542bb9418cf8fa357b9316d5d0e51ca45a979)]:
  - @graphql-markdown/telemetry@0.2.3
  - @graphql-markdown/core@1.28.2

## 1.3.1

### Patch Changes

- [#3708](https://github.com/graphql-markdown/graphql-markdown/pull/3708) [`17df16b`](https://github.com/graphql-markdown/graphql-markdown/commit/17df16b2859d58b9185f15dc838fc9c451ff7558) - Fix `formatter` set in GraphQL Config being ignored by the Docusaurus plugin: its default formatter now applies only when neither GraphQL Config nor the plugin options set one.

- [#3709](https://github.com/graphql-markdown/graphql-markdown/pull/3709) [`84a00af`](https://github.com/graphql-markdown/graphql-markdown/commit/84a00af79bfb58c7dfeb08e07c97f67e39b3e4db) - Fix GraphQL Config settings being ignored by the Nuxt theme: its default `formatter`, `rootPath`, `baseURL`, `loaders` and `printTypeOptions` now apply only when neither GraphQL Config nor the module options set them. `runGraphQLMarkdown` now returns the resolved configuration.
- Updated dependencies [[`17df16b`](https://github.com/graphql-markdown/graphql-markdown/commit/17df16b2859d58b9185f15dc838fc9c451ff7558), [`076f153`](https://github.com/graphql-markdown/graphql-markdown/commit/076f153f247d53570c808c183b21a865b2594966), [`074bd7c`](https://github.com/graphql-markdown/graphql-markdown/commit/074bd7c388f687c2efb8d928ba9c62732bf581a2), [`7ecbda9`](https://github.com/graphql-markdown/graphql-markdown/commit/7ecbda98f65ac7e7b25485afb93be3bc362bb003)]:
  - @graphql-markdown/core@1.28.1
  - @graphql-markdown/logger@1.1.7

## 1.3.0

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

- [#3668](https://github.com/graphql-markdown/graphql-markdown/pull/3668) [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c) - Add docsify formatter preset (`@graphql-markdown/formatters/docsify`) and accept `docsify` as a formatter value in CLI telemetry. The scaffolder can wire Docsify projects.

- [#3667](https://github.com/graphql-markdown/graphql-markdown/pull/3667) [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998) - Add zola formatter preset. The scaffolder can wire Zola projects.
- Updated dependencies [[`ae10ee0`](https://github.com/graphql-markdown/graphql-markdown/commit/ae10ee08c6a2df34995b4624401e16b4484fec7d), [`ed44989`](https://github.com/graphql-markdown/graphql-markdown/commit/ed449895aeb3a041e20f62395a611627745be31c), [`bb05fe5`](https://github.com/graphql-markdown/graphql-markdown/commit/bb05fe587c05564de84e8c6bd1e140a3c6bb79d6), [`44025b2`](https://github.com/graphql-markdown/graphql-markdown/commit/44025b22cf6e58244df2a5f05c3d25e6501b7055), [`20ac5f5`](https://github.com/graphql-markdown/graphql-markdown/commit/20ac5f5e59c465dfd2db2aeb452ab9b0371fc145), [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8), [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c), [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998), [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158)]:
  - @graphql-markdown/core@1.28.0
  - @graphql-markdown/telemetry@0.2.2
  - @graphql-markdown/types@1.19.0
  - @graphql-markdown/logger@1.1.6

## 1.2.3

### Patch Changes

- Updated dependencies [[`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c)]:
  - @graphql-markdown/types@1.18.0
  - @graphql-markdown/core@1.27.0
  - @graphql-markdown/logger@1.1.5
  - @graphql-markdown/telemetry@0.2.1

## 1.2.2 - 2026-11-15

Released in [GraphQL-Markdown 1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0).

## 1.2.1 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

## 1.2.0 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

- **Scaffolder**: the command printed as the next step after wiring an existing site is now `npx -p @graphql-markdown/cli@latest gqlmd graphql-to-doc`. Before, `npx` could reuse an old cached CLI that had no `graphql-config`, so `.graphqlrc` was ignored ([#3426](https://github.com/graphql-markdown/graphql-markdown/pull/3426)).

## 1.1.2 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 1.1.1 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

## 1.1.0 - 2026-09-17

Released in [GraphQL-Markdown 1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0).

## 1.0.3 - 2026-09-04

Released in [GraphQL-Markdown 1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0).

## 1.0.2 - 2026-08-30

Released in [GraphQL-Markdown 1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2).

## 1.0.1 - 2026-08-20

Released in [GraphQL-Markdown 1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1).

## 1.0.0 - 2026-05-31

Released in [GraphQL-Markdown 1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0).

## 0.7.1 - 2026-04-10

Released in [GraphQL-Markdown 1.34.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.34.0).
