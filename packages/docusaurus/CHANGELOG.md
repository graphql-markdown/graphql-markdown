# Changelog

Versions of `@graphql-markdown/docusaurus`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 1.40.0

### Minor Changes

- [#3838](https://github.com/graphql-markdown/graphql-markdown/pull/3838) [`281ace4`](https://github.com/graphql-markdown/graphql-markdown/commit/281ace4711fe115415f2ceef27b21121b0782315) - `docusaurus graphql-to-doc --watch` restarts when the Docusaurus site config changes.

### Patch Changes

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

- [#3898](https://github.com/graphql-markdown/graphql-markdown/pull/3898) [`cea2edc`](https://github.com/graphql-markdown/graphql-markdown/commit/cea2edc028e6480d03fc518e03d0d29b495043b5) - Fix: `-h` now shows the command help on `graphql-to-doc` and `gqlmd config show`, instead of being the shorthand of `--homepage`.
  
  `-h <file>` for `--homepage` is deprecated. It still sets the homepage but logs a warning, and will only show help in a future version. Use `--homepage <file>`.
  
  ```diff
  - gqlmd graphql-to-doc -h ./docs/home.md
  + gqlmd graphql-to-doc --homepage ./docs/home.md
  ```
- Updated dependencies [[`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998), [`cc01a50`](https://github.com/graphql-markdown/graphql-markdown/commit/cc01a50ff6a0cdf27d3e5061b102365fdb59bbe4), [`d9b6153`](https://github.com/graphql-markdown/graphql-markdown/commit/d9b615354835a8b41715de9878c0cc683544e64a), [`518bf18`](https://github.com/graphql-markdown/graphql-markdown/commit/518bf18806571427050acaf6239f49b1492a4ba5), [`cea2edc`](https://github.com/graphql-markdown/graphql-markdown/commit/cea2edc028e6480d03fc518e03d0d29b495043b5), [`eb3d284`](https://github.com/graphql-markdown/graphql-markdown/commit/eb3d284d489506c1875b9f42b4331001a9f14d20), [`92a2f79`](https://github.com/graphql-markdown/graphql-markdown/commit/92a2f79ddf3fab45c46691870d6d216aee12e38d), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`ea6a969`](https://github.com/graphql-markdown/graphql-markdown/commit/ea6a9694e2d23a6eb4fd621a4a546789a136f7e0), [`5a630c8`](https://github.com/graphql-markdown/graphql-markdown/commit/5a630c89ac0141598d811f8674fd4a80a9e6145a), [`b5c555a`](https://github.com/graphql-markdown/graphql-markdown/commit/b5c555a50b5eb48701f6fe644134e5b7319fc1ad), [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2), [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5), [`b32f76d`](https://github.com/graphql-markdown/graphql-markdown/commit/b32f76d2a1186f6b80d288b1e887eda984063b52), [`216db33`](https://github.com/graphql-markdown/graphql-markdown/commit/216db33c1aff7cbc8e3ee68a5d1d7bea67b3ecad), [`77c1e3f`](https://github.com/graphql-markdown/graphql-markdown/commit/77c1e3f8c2ff3bf08cf66f5d842e32bc9461d9e5), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`bec41b0`](https://github.com/graphql-markdown/graphql-markdown/commit/bec41b04646df6ad5827ac06c3b098ca00c1dae0), [`38328d6`](https://github.com/graphql-markdown/graphql-markdown/commit/38328d6141a730991a0781f038e4d14c41b7c24c), [`e00513f`](https://github.com/graphql-markdown/graphql-markdown/commit/e00513f262bc276fdf61b8f6655ae22ea6dfa23d), [`cb93ee4`](https://github.com/graphql-markdown/graphql-markdown/commit/cb93ee42e78a77c21f96d38aed2f1264025b5bf3), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`5219a42`](https://github.com/graphql-markdown/graphql-markdown/commit/5219a4280291b54681a6202d293f53626d064e8c), [`010fa53`](https://github.com/graphql-markdown/graphql-markdown/commit/010fa53bbd335e5577468aac5ea1bc86083808f4)]:
  - @graphql-markdown/cli@1.4.0
  - @graphql-markdown/types@1.20.0
  - @graphql-markdown/formatters@1.5.0
  - @graphql-markdown/utils@1.15.0
  - @graphql-markdown/logger@1.1.9

## 1.39.7

### Patch Changes

- [#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782) [`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6) - The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.
- Updated dependencies [[`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6)]:
  - @graphql-markdown/cli@1.3.3
  - @graphql-markdown/formatters@1.4.1
  - @graphql-markdown/logger@1.1.8
  - @graphql-markdown/types@1.19.1
  - @graphql-markdown/utils@1.14.6

## 1.39.6

### Patch Changes

- Updated dependencies [[`407542b`](https://github.com/graphql-markdown/graphql-markdown/commit/407542bb9418cf8fa357b9316d5d0e51ca45a979), [`623c79a`](https://github.com/graphql-markdown/graphql-markdown/commit/623c79ad355af706080e48807cfc59d57076433c)]:
  - @graphql-markdown/formatters@1.4.0
  - @graphql-markdown/cli@1.3.2

## 1.39.5

### Patch Changes

- Updated dependencies [[`17df16b`](https://github.com/graphql-markdown/graphql-markdown/commit/17df16b2859d58b9185f15dc838fc9c451ff7558), [`84a00af`](https://github.com/graphql-markdown/graphql-markdown/commit/84a00af79bfb58c7dfeb08e07c97f67e39b3e4db), [`1f860eb`](https://github.com/graphql-markdown/graphql-markdown/commit/1f860eb10a3e522f5ccc9718c05efea95df4dc53), [`074bd7c`](https://github.com/graphql-markdown/graphql-markdown/commit/074bd7c388f687c2efb8d928ba9c62732bf581a2), [`7ecbda9`](https://github.com/graphql-markdown/graphql-markdown/commit/7ecbda98f65ac7e7b25485afb93be3bc362bb003)]:
  - @graphql-markdown/cli@1.3.1
  - @graphql-markdown/utils@1.14.5
  - @graphql-markdown/logger@1.1.7
  - @graphql-markdown/formatters@1.3.1

## 1.39.4

### Patch Changes

- [#3668](https://github.com/graphql-markdown/graphql-markdown/pull/3668) [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c) - Add docsify formatter preset (`@graphql-markdown/formatters/docsify`) and accept `docsify` as a formatter value in CLI telemetry. The scaffolder can wire Docsify projects.

- [#3667](https://github.com/graphql-markdown/graphql-markdown/pull/3667) [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998) - Add zola formatter preset. The scaffolder can wire Zola projects.
- Updated dependencies [[`05ebd51`](https://github.com/graphql-markdown/graphql-markdown/commit/05ebd518ab487c8aa1ab4e76eabefa3de0825076), [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8), [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c), [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998), [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158)]:
  - @graphql-markdown/formatters@1.3.0
  - @graphql-markdown/types@1.19.0
  - @graphql-markdown/cli@1.3.0
  - @graphql-markdown/logger@1.1.6
  - @graphql-markdown/utils@1.14.4

## 1.39.3

### Patch Changes

- Updated dependencies [[`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c), [`96c28b8`](https://github.com/graphql-markdown/graphql-markdown/commit/96c28b8add8c3ef38f5e884baec3b7d02134733c), [`9383078`](https://github.com/graphql-markdown/graphql-markdown/commit/93830782bb090c7cfe82004ce09e0a5702868d44), [`51806c8`](https://github.com/graphql-markdown/graphql-markdown/commit/51806c83d6606cf46ee2de44ed6661916570f608), [`c95aef8`](https://github.com/graphql-markdown/graphql-markdown/commit/c95aef84c89655c4b3918de80daa010058f4d1f0), [`8876620`](https://github.com/graphql-markdown/graphql-markdown/commit/8876620093a2d13ba0f11d6f9bee20cada9de941)]:
  - @graphql-markdown/types@1.18.0
  - @graphql-markdown/formatters@1.2.3
  - @graphql-markdown/utils@1.14.3
  - @graphql-markdown/cli@1.2.3
  - @graphql-markdown/logger@1.1.5

## 1.39.2 - 2026-11-15

Released in [GraphQL-Markdown 1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0).

## 1.39.1 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

## 1.39.0 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

## 1.38.1 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 1.38.0 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

## 1.37.0 - 2026-09-17

Released in [GraphQL-Markdown 1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0).

## 1.36.0 - 2026-09-04

Released in [GraphQL-Markdown 1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0).

## 1.35.2 - 2026-08-30

Released in [GraphQL-Markdown 1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2).

## 1.35.1 - 2026-08-20

Released in [GraphQL-Markdown 1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1).

## 1.35.0 - 2026-05-31

Released in [GraphQL-Markdown 1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0).

## 1.34.0 - 2026-04-10

Released in [GraphQL-Markdown 1.34.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.34.0).
