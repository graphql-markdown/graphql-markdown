# Changelog

Versions of `@graphql-markdown/utils`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 1.15.0

### Minor Changes

- [#3831](https://github.com/graphql-markdown/graphql-markdown/pull/3831) [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249) - Output adapters can now provide an optional `removeFile(filePath)` to delete a page they wrote earlier. The built-in file system adapter implements it, and existing custom adapters keep working without it.

- [#3831](https://github.com/graphql-markdown/graphql-markdown/pull/3831) [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249) - Add `createStagingAdapter` (`@graphql-markdown/utils/staging-adapter`): an output adapter that keeps a run's pages in memory, then writes only the changed ones and removes the pages of the previous run that were not written again.

- [#3836](https://github.com/graphql-markdown/graphql-markdown/pull/3836) [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa) - Export `createStagingAdapter` from the package entry point.

### Patch Changes

- [#3877](https://github.com/graphql-markdown/graphql-markdown/pull/3877) [`216db33`](https://github.com/graphql-markdown/graphql-markdown/commit/216db33c1aff7cbc8e3ee68a5d1d7bea67b3ecad) - The optional `prettier` peer dependency now accepts any Prettier 3 version (`^3.0.0`) instead of exactly 3.10.2, so your own Prettier is used and not installed again.

- [#3812](https://github.com/graphql-markdown/graphql-markdown/pull/3812) [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541) - Add `resolveCacheDir` and `getDefaultDiffDir`, which resolve a per-user cache folder for the schema reference.

- [`bec41b0`](https://github.com/graphql-markdown/graphql-markdown/commit/bec41b04646df6ad5827ac06c3b098ca00c1dae0) - Schema text can no longer inject MDC components (`::name` blocks, inline `:name`) into Nuxt Content / Docus sites. Such colons are written as `&#x003A;`, which renders as `:`. Emoji shortcodes like ` :smile:` in descriptions now render literally.
  
  ```md
  <!-- before: rendered as a live component -->
  
  ::iframe
  
  <!-- after: rendered as plain text "::iframe" -->
  
  &#x003A;:iframe
  ```

- [`38328d6`](https://github.com/graphql-markdown/graphql-markdown/commit/38328d6141a730991a0781f038e4d14c41b7c24c) - Code fences in schema text are now kept as code only when all supported renderers (including Python-Markdown, used by MkDocs and Pelican) agree that they are code. Otherwise, their content is escaped like regular text.
  
  For example, a fence opened with 3 backticks and closed with 4 is now escaped:
  
  `````text
  ```
  <b>raw HTML</b>
  ````
  `````

- [#3871](https://github.com/graphql-markdown/graphql-markdown/pull/3871) [`e00513f`](https://github.com/graphql-markdown/graphql-markdown/commit/e00513f262bc276fdf61b8f6655ae22ea6dfa23d) - Links in schema descriptions whose path has a query string with `&`, such as `[search](/search?q=1&page=2)`, stay links again. Character references and backslash escapes are decoded before the scheme is checked, so obfuscated links such as `javascript&[#58](https://github.com/graphql-markdown/graphql-markdown/issues/58);…` are still rendered as plain text.

- [#3801](https://github.com/graphql-markdown/graphql-markdown/pull/3801) [`cb93ee4`](https://github.com/graphql-markdown/graphql-markdown/commit/cb93ee42e78a77c21f96d38aed2f1264025b5bf3) - Resolve the Prettier configuration once per run instead of once per page when `pretty` is enabled, and report a formatting error as such instead of claiming Prettier is missing.

- [#3810](https://github.com/graphql-markdown/graphql-markdown/pull/3810) [`5219a42`](https://github.com/graphql-markdown/graphql-markdown/commit/5219a4280291b54681a6202d293f53626d064e8c) - Links in schema text only become links when they point to an `http`/`https` URL or a relative path. Any other scheme (`javascript:`, `data:`, `mailto:`, …) is now rendered as plain text, so a schema description cannot inject a script link into the generated pages.
- Updated dependencies [[`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998), [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2), [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5), [`77c1e3f`](https://github.com/graphql-markdown/graphql-markdown/commit/77c1e3f8c2ff3bf08cf66f5d842e32bc9461d9e5), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa)]:
  - @graphql-markdown/types@1.20.0

## 1.14.6

### Patch Changes

- [#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782) [`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6) - The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.
- Updated dependencies [[`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6)]:
  - @graphql-markdown/types@1.19.1

## 1.14.5

### Patch Changes

- [#3711](https://github.com/graphql-markdown/graphql-markdown/pull/3711) [`1f860eb`](https://github.com/graphql-markdown/graphql-markdown/commit/1f860eb10a3e522f5ccc9718c05efea95df4dc53) - Generated pages now separate blocks with exactly one blank line and no longer leave trailing spaces on headings and quote lines. Rendered output is unchanged.

- [#3717](https://github.com/graphql-markdown/graphql-markdown/pull/3717) [`074bd7c`](https://github.com/graphql-markdown/graphql-markdown/commit/074bd7c388f687c2efb8d928ba9c62732bf581a2) - Relative module paths in the configuration are now resolved from the current working directory, like `rootPath` and `homepage`. This applies to `formatter` (for example `formatter: "./lib/custom-mdx.cjs"`), `loaders` and a custom diff module. They used to be resolved from the installed package folder, so the module failed to load: the default formatter was used, the loader failed, or the diff check was skipped.
  
  `runtimeModuleSpecifier()` in `@graphql-markdown/utils` now returns a relative path as a `file:` URL resolved from `process.cwd()`.

## 1.14.4

### Patch Changes

- Updated dependencies [[`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8), [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158)]:
  - @graphql-markdown/types@1.19.0

## 1.14.3

### Patch Changes

- [`96c28b8`](https://github.com/graphql-markdown/graphql-markdown/commit/96c28b8add8c3ef38f5e884baec3b7d02134733c) - Security fix (GHSA-x2g8-7ch4-h792): MDX special characters in schema descriptions are now always escaped outside real code. Before, a single unmatched backtick turned escaping off for the text before it, letting a schema author inject raw HTML or MDX into the generated pages. Code is now left unescaped only where Markdown is certain to parse it as code: inline code on a single line, and fenced code blocks starting at column 0 after the first line. Anything ambiguous is escaped, so its special characters show as HTML entities: inline code that wraps onto a second line, sits on a line with `|` or a link, or follows an unmatched backtick, and fenced code blocks that are indented, use `~~~`, or open the description.
- Updated dependencies [[`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c)]:
  - @graphql-markdown/types@1.18.0

## 1.14.2 - 2026-11-15

Released in [GraphQL-Markdown 1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0).

1.42.0 sends less telemetry, fixes a slow-regex issue in `@graphql-markdown/utils`, and fixes generated pages for DocFX and Vocs.

- 🔒 **`@graphql-markdown/utils`**: `stringCaseBuilder` (behind `kebabCase` and `startCase`, used for page slugs and titles) could take polynomial time on long runs of letters and digits (ReDoS). Word splitting now runs in linear time with the same output ([#3547](https://github.com/graphql-markdown/graphql-markdown/pull/3547)).

## 1.14.1 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

## 1.14.0 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

## 1.13.3 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 1.13.2 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

## 1.13.1 - 2026-09-17

Released in [GraphQL-Markdown 1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0).

## 1.13.0 - 2026-09-04

Released in [GraphQL-Markdown 1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0).

## 1.12.2 - 2026-08-30

Released in [GraphQL-Markdown 1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2).

## 1.12.1 - 2026-08-20

Released in [GraphQL-Markdown 1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1).

## 1.12.0 - 2026-05-31

Released in [GraphQL-Markdown 1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0).

## 1.11.0 - 2026-04-10

Released in [GraphQL-Markdown 1.34.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.34.0).

- Event base classes (`CancellableEvent`, `DataEvent`, `DataOutputEvent`) moved from `@graphql-markdown/core` -> `@graphql-markdown/utils`, making them available to downstream consumers.
