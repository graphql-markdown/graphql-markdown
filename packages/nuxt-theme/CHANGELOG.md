# Changelog

Versions of `@graphql-markdown/nuxt-theme`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 0.4.0

### Minor Changes

- [#3840](https://github.com/graphql-markdown/graphql-markdown/pull/3840) [`b497b43`](https://github.com/graphql-markdown/graphql-markdown/commit/b497b43a37a60320ac272f1b46c2cb930f88a577) - `nuxt dev` now regenerates the docs in-process when the schema changes, without restarting Nuxt. Set `gqlmdGenerate: { watch: false }` to turn it off, and use `combineGenerateDocs` to watch several schemas.

### Patch Changes

- [#3825](https://github.com/graphql-markdown/graphql-markdown/pull/3825) [`6059893`](https://github.com/graphql-markdown/graphql-markdown/commit/6059893e921ed8e524afbd779c34edbe4f70e589) - Editing `generate-docs.ts` while `nuxt dev` is running now takes effect. Nuxt restarted as expected, but the old version of the file was reused, so changes such as a new `groupByDirective` option were ignored until you stopped and restarted dev.

- [#3875](https://github.com/graphql-markdown/graphql-markdown/pull/3875) [`b32f76d`](https://github.com/graphql-markdown/graphql-markdown/commit/b32f76d2a1186f6b80d288b1e887eda984063b52) - Include the LICENSE file in the published package.

- [`bec41b0`](https://github.com/graphql-markdown/graphql-markdown/commit/bec41b04646df6ad5827ac06c3b098ca00c1dae0) - Schema text can no longer inject MDC components (`::name` blocks, inline `:name`) into Nuxt Content / Docus sites. Such colons are written as `&#x003A;`, which renders as `:`. Emoji shortcodes like ` :smile:` in descriptions now render literally.
  
  ```md
  <!-- before: rendered as a live component -->
  
  ::iframe
  
  <!-- after: rendered as plain text "::iframe" -->
  
  &#x003A;:iframe
  ```
- Updated dependencies [[`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998), [`cc01a50`](https://github.com/graphql-markdown/graphql-markdown/commit/cc01a50ff6a0cdf27d3e5061b102365fdb59bbe4), [`d9b6153`](https://github.com/graphql-markdown/graphql-markdown/commit/d9b615354835a8b41715de9878c0cc683544e64a), [`518bf18`](https://github.com/graphql-markdown/graphql-markdown/commit/518bf18806571427050acaf6239f49b1492a4ba5), [`cea2edc`](https://github.com/graphql-markdown/graphql-markdown/commit/cea2edc028e6480d03fc518e03d0d29b495043b5), [`eb3d284`](https://github.com/graphql-markdown/graphql-markdown/commit/eb3d284d489506c1875b9f42b4331001a9f14d20), [`92a2f79`](https://github.com/graphql-markdown/graphql-markdown/commit/92a2f79ddf3fab45c46691870d6d216aee12e38d), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`ea6a969`](https://github.com/graphql-markdown/graphql-markdown/commit/ea6a9694e2d23a6eb4fd621a4a546789a136f7e0), [`5a630c8`](https://github.com/graphql-markdown/graphql-markdown/commit/5a630c89ac0141598d811f8674fd4a80a9e6145a), [`b5c555a`](https://github.com/graphql-markdown/graphql-markdown/commit/b5c555a50b5eb48701f6fe644134e5b7319fc1ad), [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2), [`b32f76d`](https://github.com/graphql-markdown/graphql-markdown/commit/b32f76d2a1186f6b80d288b1e887eda984063b52), [`216db33`](https://github.com/graphql-markdown/graphql-markdown/commit/216db33c1aff7cbc8e3ee68a5d1d7bea67b3ecad), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`bec41b0`](https://github.com/graphql-markdown/graphql-markdown/commit/bec41b04646df6ad5827ac06c3b098ca00c1dae0), [`38328d6`](https://github.com/graphql-markdown/graphql-markdown/commit/38328d6141a730991a0781f038e4d14c41b7c24c), [`e00513f`](https://github.com/graphql-markdown/graphql-markdown/commit/e00513f262bc276fdf61b8f6655ae22ea6dfa23d), [`cb93ee4`](https://github.com/graphql-markdown/graphql-markdown/commit/cb93ee42e78a77c21f96d38aed2f1264025b5bf3), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`5219a42`](https://github.com/graphql-markdown/graphql-markdown/commit/5219a4280291b54681a6202d293f53626d064e8c), [`010fa53`](https://github.com/graphql-markdown/graphql-markdown/commit/010fa53bbd335e5577468aac5ea1bc86083808f4)]:
  - @graphql-markdown/cli@1.4.0
  - @graphql-markdown/formatters@1.5.0
  - @graphql-markdown/utils@1.15.0

## 0.3.3

### Patch Changes

- Updated dependencies [[`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6)]:
  - @graphql-markdown/cli@1.3.3
  - @graphql-markdown/formatters@1.4.1
  - @graphql-markdown/utils@1.14.6

## 0.3.2

### Patch Changes

- [#3728](https://github.com/graphql-markdown/graphql-markdown/pull/3728) [`7584a6b`](https://github.com/graphql-markdown/graphql-markdown/commit/7584a6bd28df1d5d820d4ddefbd3719223752d92) - List types keep their brackets in field and argument headings. Nuxt Content read `[Project!]` as an inline span, so a field typed `[Project!]!` was shown as `Project!!`; it now reads `[Project!]!`.
- Updated dependencies [[`407542b`](https://github.com/graphql-markdown/graphql-markdown/commit/407542bb9418cf8fa357b9316d5d0e51ca45a979), [`623c79a`](https://github.com/graphql-markdown/graphql-markdown/commit/623c79ad355af706080e48807cfc59d57076433c)]:
  - @graphql-markdown/formatters@1.4.0
  - @graphql-markdown/cli@1.3.2

## 0.3.1

### Patch Changes

- [#3709](https://github.com/graphql-markdown/graphql-markdown/pull/3709) [`84a00af`](https://github.com/graphql-markdown/graphql-markdown/commit/84a00af79bfb58c7dfeb08e07c97f67e39b3e4db) - Fix GraphQL Config settings being ignored by the Nuxt theme: its default `formatter`, `rootPath`, `baseURL`, `loaders` and `printTypeOptions` now apply only when neither GraphQL Config nor the module options set them. `runGraphQLMarkdown` now returns the resolved configuration.
- Updated dependencies [[`17df16b`](https://github.com/graphql-markdown/graphql-markdown/commit/17df16b2859d58b9185f15dc838fc9c451ff7558), [`84a00af`](https://github.com/graphql-markdown/graphql-markdown/commit/84a00af79bfb58c7dfeb08e07c97f67e39b3e4db)]:
  - @graphql-markdown/cli@1.3.1

## 0.3.0

### Minor Changes

- [#3676](https://github.com/graphql-markdown/graphql-markdown/pull/3676) [`6871ecf`](https://github.com/graphql-markdown/graphql-markdown/commit/6871ecf36e8068824d6f46fab449540f523ecbd2) - Export the theme formatter as `@graphql-markdown/nuxt-theme/formatter`, so custom formatters can wrap it.

### Patch Changes

- [#3678](https://github.com/graphql-markdown/graphql-markdown/pull/3678) [`57afe9e`](https://github.com/graphql-markdown/graphql-markdown/commit/57afe9e70f5aa56406886136e1ffa5604353e4d0) - Deprecation notices keep their links and inline code, and type-level notices no longer repeat the badge text.

- [#3625](https://github.com/graphql-markdown/graphql-markdown/pull/3625) [`7c94b94`](https://github.com/graphql-markdown/graphql-markdown/commit/7c94b94e3d819bd5a8f0b686d6c9af7eebcfc495) - - Keep straight quotes and other entity-producing characters out of search snippets.
    - Search now drops straight double quotes and indexes `'`, `&`, `<` and `>` as `’`, `+`, `‹` and `›`, so a search for those exact characters no longer matches.
  - Name deprecated sidebar entries for screen readers with an `aria-label`.
  - Add the site title to reference page titles.

- [#3675](https://github.com/graphql-markdown/graphql-markdown/pull/3675) [`035fb6f`](https://github.com/graphql-markdown/graphql-markdown/commit/035fb6f8e642a9c926c2816ae679906860efff66) - `createGenerateDocs` now forwards every GraphQL-Markdown option it doesn't set itself (for example `telemetry: false`, `pretty`, `force`), instead of silently dropping them.
- Updated dependencies [[`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c), [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998), [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158)]:
  - @graphql-markdown/cli@1.3.0

## 0.2.4

### Patch Changes

- [#3621](https://github.com/graphql-markdown/graphql-markdown/pull/3621) [`c5c1448`](https://github.com/graphql-markdown/graphql-markdown/commit/c5c14480eeebf565022e862b004c17cf9b46e1c4) - Render type badges and deprecation callouts as Nuxt UI components in production builds instead of raw `<UBadge>`/`<UAlert>` tags.

- [#3620](https://github.com/graphql-markdown/graphql-markdown/pull/3620) [`b17ec24`](https://github.com/graphql-markdown/graphql-markdown/commit/b17ec24c1f2840f3ac4eb9e0b411de29d7989313) - Fix search finding nothing on the single-page reference by matching results to the sidebar anchors and cleaning the search index.
  Stop the code-group kind badge from covering the first line of a snippet.
  Group directives in their own "Directives" sidebar section instead of under "Types".

## 0.2.3

### Patch Changes

- Updated dependencies []:
  - @graphql-markdown/cli@1.2.3

## 0.2.2 - 2026-11-15

Released in [GraphQL-Markdown 1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0).

## 0.2.1 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

## 0.2.0 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

1.40.0 introduces **anonymous usage telemetry** (opt-out), polishes the reference pages of the Nuxt theme (`@graphql-markdown/nuxt-theme` 0.2.0), adds a generic MDX preset, and lets `create-graphql-markdown-docs` scaffold plain Markdown and MDX projects.

## 0.1.3 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 0.1.2 - 2026-10-08

Released in [GraphQL-Markdown 1.38.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.1).

1.38.1 fixes `@graphql-markdown/nuxt-theme`, which did not work when installed from npm. If you use the Nuxt theme, upgrade to `0.1.2`. No other package changes.

## 0.1.1 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

**`@graphql-markdown/nuxt-theme`: a Nuxt layer for API reference sites.** It's built on Nuxt Content and Nuxt UI:
