# Changelog

Versions of `@graphql-markdown/diff`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 1.2.0

### Minor Changes

- [#3829](https://github.com/graphql-markdown/graphql-markdown/pull/3829) [`d0f194e`](https://github.com/graphql-markdown/graphql-markdown/commit/d0f194e9f8a5a4976eb0d06153b2cc9cbe72ae0e) - The schema hash and the saved `SCHEMA-DIFF` reference now include applied directives, so a directive-only change (used by `groupByDirective`, `--only` and `--skip`) is detected.
  
  ⚠️ Breaking change: existing saved hashes change once, so the first run after upgrading regenerates the documentation.
  
  `checkSchemaChanges` now only compares and no longer writes the reference when it is missing (it reports a change). The reference is written by `updateSchemaReference`, which core calls after a successful generation.

### Patch Changes

- [#3882](https://github.com/graphql-markdown/graphql-markdown/pull/3882) [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892) - The schema reference folder warning is logged once per run instead of twice, and the success message separates several schema locations with a comma and a space.

- [#3812](https://github.com/graphql-markdown/graphql-markdown/pull/3812) [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541) - Write the schema reference atomically, and check the default reference folder (real directory, owned by the user, not writable by others) before using it. When the check fails the schema is treated as changed. A folder set with `tmpDir` is never checked.

- [#3802](https://github.com/graphql-markdown/graphql-markdown/pull/3802) [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7) - Add `updateSchemaReference`, which refreshes the stored schema copy or hash after a successful generation.
- Updated dependencies [[`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998), [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2), [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5), [`216db33`](https://github.com/graphql-markdown/graphql-markdown/commit/216db33c1aff7cbc8e3ee68a5d1d7bea67b3ecad), [`77c1e3f`](https://github.com/graphql-markdown/graphql-markdown/commit/77c1e3f8c2ff3bf08cf66f5d842e32bc9461d9e5), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`bec41b0`](https://github.com/graphql-markdown/graphql-markdown/commit/bec41b04646df6ad5827ac06c3b098ca00c1dae0), [`38328d6`](https://github.com/graphql-markdown/graphql-markdown/commit/38328d6141a730991a0781f038e4d14c41b7c24c), [`e00513f`](https://github.com/graphql-markdown/graphql-markdown/commit/e00513f262bc276fdf61b8f6655ae22ea6dfa23d), [`cb93ee4`](https://github.com/graphql-markdown/graphql-markdown/commit/cb93ee42e78a77c21f96d38aed2f1264025b5bf3), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`5219a42`](https://github.com/graphql-markdown/graphql-markdown/commit/5219a4280291b54681a6202d293f53626d064e8c)]:
  - @graphql-markdown/types@1.20.0
  - @graphql-markdown/utils@1.15.0
  - @graphql-markdown/logger@1.1.9

## 1.1.28

### Patch Changes

- [#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782) [`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6) - The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.
- Updated dependencies [[`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6)]:
  - @graphql-markdown/graphql@1.4.2
  - @graphql-markdown/types@1.19.1
  - @graphql-markdown/utils@1.14.6

## 1.1.27

### Patch Changes

- Updated dependencies [[`1f860eb`](https://github.com/graphql-markdown/graphql-markdown/commit/1f860eb10a3e522f5ccc9718c05efea95df4dc53), [`074bd7c`](https://github.com/graphql-markdown/graphql-markdown/commit/074bd7c388f687c2efb8d928ba9c62732bf581a2)]:
  - @graphql-markdown/utils@1.14.5
  - @graphql-markdown/graphql@1.4.1

## 1.1.26

### Patch Changes

- Updated dependencies [[`3ce5fef`](https://github.com/graphql-markdown/graphql-markdown/commit/3ce5fefd46bea700cb694e15b3e783963d979dd9), [`20ac5f5`](https://github.com/graphql-markdown/graphql-markdown/commit/20ac5f5e59c465dfd2db2aeb452ab9b0371fc145), [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8), [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158)]:
  - @graphql-markdown/graphql@1.4.0
  - @graphql-markdown/types@1.19.0
  - @graphql-markdown/utils@1.14.4

## 1.1.25

### Patch Changes

- Updated dependencies [[`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c), [`96c28b8`](https://github.com/graphql-markdown/graphql-markdown/commit/96c28b8add8c3ef38f5e884baec3b7d02134733c), [`d368bb7`](https://github.com/graphql-markdown/graphql-markdown/commit/d368bb793526bf4f0f408d288e3dbfbf62341c20)]:
  - @graphql-markdown/types@1.18.0
  - @graphql-markdown/utils@1.14.3
  - @graphql-markdown/graphql@1.3.6

## 1.1.24 - 2026-11-15

Released in [GraphQL-Markdown 1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0).

## 1.1.23 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

The JSR packages target GraphQL.js 17. Optional features keep loading their package on first use: `graphql-config`, `prettier` and `@graphql-markdown/diff` are not installed with `core`. On Deno they are fetched from npm or JSR at runtime, which needs `--allow-import`. The CLI, the Docusaurus plugin, the Nuxt theme and the scaffolder stay on npm ([#3486](https://github.com/graphql-markdown/graphql-markdown/pull/3486)).

## 1.1.22 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

## 1.1.21 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 1.1.20 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

## 1.1.19 - 2026-09-17

Released in [GraphQL-Markdown 1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0).

## 1.1.18 - 2026-09-04

Released in [GraphQL-Markdown 1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0).

## 1.1.17 - 2026-08-30

Released in [GraphQL-Markdown 1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2).

## 1.1.16 - 2026-08-20

Released in [GraphQL-Markdown 1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1).

## 1.1.15 - 2026-05-31

Released in [GraphQL-Markdown 1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0).

## 1.1.14 - 2026-04-10

Released in [GraphQL-Markdown 1.34.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.34.0).
