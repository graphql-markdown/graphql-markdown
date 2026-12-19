# Changelog

Versions of `@graphql-markdown/printer-legacy`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 1.21.4

### Patch Changes

- [#3805](https://github.com/graphql-markdown/graphql-markdown/pull/3805) [`85a6c07`](https://github.com/graphql-markdown/graphql-markdown/commit/85a6c07ce1c7f5565e1f4f95f12f4688a325d47c) - Fence very large code blocks without a stack overflow when they contain many backtick runs.

- [#3805](https://github.com/graphql-markdown/graphql-markdown/pull/3805) [`85a6c07`](https://github.com/graphql-markdown/graphql-markdown/commit/85a6c07ce1c7f5565e1f4f95f12f4688a325d47c) - Compute the schema map used for the "Returned By", "Member Of" and "Implemented By" sections once per schema instead of three times per page, which made generation much slower on large schemas.
- Updated dependencies [[`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998), [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`f553fdb`](https://github.com/graphql-markdown/graphql-markdown/commit/f553fdbda1f0e4d3226930e69a87df92235696a7), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`ea6a969`](https://github.com/graphql-markdown/graphql-markdown/commit/ea6a9694e2d23a6eb4fd621a4a546789a136f7e0), [`5a630c8`](https://github.com/graphql-markdown/graphql-markdown/commit/5a630c89ac0141598d811f8674fd4a80a9e6145a), [`b5c555a`](https://github.com/graphql-markdown/graphql-markdown/commit/b5c555a50b5eb48701f6fe644134e5b7319fc1ad), [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2), [`85a6c07`](https://github.com/graphql-markdown/graphql-markdown/commit/85a6c07ce1c7f5565e1f4f95f12f4688a325d47c), [`b40bf63`](https://github.com/graphql-markdown/graphql-markdown/commit/b40bf631e81d401ce7ed618c1bb0ef5fbfe51bab), [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5), [`b32f76d`](https://github.com/graphql-markdown/graphql-markdown/commit/b32f76d2a1186f6b80d288b1e887eda984063b52), [`216db33`](https://github.com/graphql-markdown/graphql-markdown/commit/216db33c1aff7cbc8e3ee68a5d1d7bea67b3ecad), [`77c1e3f`](https://github.com/graphql-markdown/graphql-markdown/commit/77c1e3f8c2ff3bf08cf66f5d842e32bc9461d9e5), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`bec41b0`](https://github.com/graphql-markdown/graphql-markdown/commit/bec41b04646df6ad5827ac06c3b098ca00c1dae0), [`38328d6`](https://github.com/graphql-markdown/graphql-markdown/commit/38328d6141a730991a0781f038e4d14c41b7c24c), [`e00513f`](https://github.com/graphql-markdown/graphql-markdown/commit/e00513f262bc276fdf61b8f6655ae22ea6dfa23d), [`cb93ee4`](https://github.com/graphql-markdown/graphql-markdown/commit/cb93ee42e78a77c21f96d38aed2f1264025b5bf3), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`5219a42`](https://github.com/graphql-markdown/graphql-markdown/commit/5219a4280291b54681a6202d293f53626d064e8c)]:
  - @graphql-markdown/types@1.20.0
  - @graphql-markdown/graphql@1.4.3
  - @graphql-markdown/formatters@1.5.0
  - @graphql-markdown/utils@1.15.0

## 1.21.3

### Patch Changes

- [#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782) [`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6) - The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.
- Updated dependencies [[`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6)]:
  - @graphql-markdown/formatters@1.4.1
  - @graphql-markdown/graphql@1.4.2
  - @graphql-markdown/types@1.19.1
  - @graphql-markdown/utils@1.14.6

## 1.21.2

### Patch Changes

- [#3733](https://github.com/graphql-markdown/graphql-markdown/pull/3733) [`d23b71b`](https://github.com/graphql-markdown/graphql-markdown/commit/d23b71bad8a9c79de4359512535239dad67d1d29) - Each generation run now uses its own options. A second run in the same Node.js process, such as a script that renders two GraphQL Config projects one after the other, no longer reuses the first run's formatter and settings.

- [#3767](https://github.com/graphql-markdown/graphql-markdown/pull/3767) [`a219cb6`](https://github.com/graphql-markdown/graphql-markdown/commit/a219cb6a2a9d8898b8f74b17ca5d9557ad1c1781) - The "Used by" and other relation lists sort entries by name, and only use the page link to break ties, so their order no longer changes with the page URLs (for example with the flat hierarchy).
- Updated dependencies [[`407542b`](https://github.com/graphql-markdown/graphql-markdown/commit/407542bb9418cf8fa357b9316d5d0e51ca45a979), [`623c79a`](https://github.com/graphql-markdown/graphql-markdown/commit/623c79ad355af706080e48807cfc59d57076433c)]:
  - @graphql-markdown/formatters@1.4.0

## 1.21.1

### Patch Changes

- [#3711](https://github.com/graphql-markdown/graphql-markdown/pull/3711) [`1f860eb`](https://github.com/graphql-markdown/graphql-markdown/commit/1f860eb10a3e522f5ccc9718c05efea95df4dc53) - Generated pages now separate blocks with exactly one blank line and no longer leave trailing spaces on headings and quote lines. Rendered output is unchanged.
- Updated dependencies [[`1f860eb`](https://github.com/graphql-markdown/graphql-markdown/commit/1f860eb10a3e522f5ccc9718c05efea95df4dc53), [`074bd7c`](https://github.com/graphql-markdown/graphql-markdown/commit/074bd7c388f687c2efb8d928ba9c62732bf581a2)]:
  - @graphql-markdown/utils@1.14.5
  - @graphql-markdown/graphql@1.4.1
  - @graphql-markdown/formatters@1.3.1

## 1.21.0

### Minor Changes

- [#3663](https://github.com/graphql-markdown/graphql-markdown/pull/3663) [`3ce5fef`](https://github.com/graphql-markdown/graphql-markdown/commit/3ce5fefd46bea700cb694e15b3e783963d979dd9) - - `getSchemaEntity` no longer requires print options and unwraps `NonNull`/`List` types. `isEntity` decorator predicates and the decorator context `entity` now resolve wrapped (`List`/`NonNull`) types instead of returning undefined.
  - Export `toLink` from `@graphql-markdown/printer-legacy`, so custom formatters can build the same entity links as the printer.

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

- [#3636](https://github.com/graphql-markdown/graphql-markdown/pull/3636) [`20ac5f5`](https://github.com/graphql-markdown/graphql-markdown/commit/20ac5f5e59c465dfd2db2aeb452ab9b0371fc145) - Point documentation links at the reorganized graphql-markdown.dev pages (`/docs/customize/…`, `/docs/guides/…`, `/docs/reference/…`), so the CLI telemetry notice, the custom directive error message and the API reference no longer go through redirects.

- [#3664](https://github.com/graphql-markdown/graphql-markdown/pull/3664) [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8) - Formatter functions exported next to a spread preset (`{ ...preset, formatMDXBadge }`) now override the ones built by the preset's `createMDXFormatter`. `formatMDXPermalink` now receives the generator `meta`, so spread Docusaurus presets keep version-aware permalinks.

- [#3668](https://github.com/graphql-markdown/graphql-markdown/pull/3668) [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c) - Add docsify formatter preset (`@graphql-markdown/formatters/docsify`) and accept `docsify` as a formatter value in CLI telemetry. The scaffolder can wire Docsify projects.

- [#3667](https://github.com/graphql-markdown/graphql-markdown/pull/3667) [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998) - Add zola formatter preset. The scaffolder can wire Zola projects.
- Updated dependencies [[`05ebd51`](https://github.com/graphql-markdown/graphql-markdown/commit/05ebd518ab487c8aa1ab4e76eabefa3de0825076), [`3ce5fef`](https://github.com/graphql-markdown/graphql-markdown/commit/3ce5fefd46bea700cb694e15b3e783963d979dd9), [`20ac5f5`](https://github.com/graphql-markdown/graphql-markdown/commit/20ac5f5e59c465dfd2db2aeb452ab9b0371fc145), [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8), [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c), [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998), [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158)]:
  - @graphql-markdown/formatters@1.3.0
  - @graphql-markdown/graphql@1.4.0
  - @graphql-markdown/types@1.19.0
  - @graphql-markdown/utils@1.14.4

## 1.20.0

### Minor Changes

- [#3601](https://github.com/graphql-markdown/graphql-markdown/pull/3601) [`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c) - Add the optional `formatMDXTitle` formatter function to print a visible page title after the front matter, for frameworks that do not render the front matter `title`. The DocFX preset uses it to print a `# Title` heading, so generated DocFX pages are no longer missing their title. The title is printed in a new `title` page section, after the front matter whatever the `frontMatter` option, so `print:beforeComposePageType` handlers can change or remove it. `title` is therefore a reserved section id: a decorator with the id `title` is now rejected like the other built-in section ids.

### Patch Changes

- [`d368bb7`](https://github.com/graphql-markdown/graphql-markdown/commit/d368bb793526bf4f0f408d288e3dbfbf62341c20) - Security fix (GHSA-8r4f-p963-7296): the GraphQL code block and the example code block now use a fence longer than any run of backticks in the code, so text from the schema can no longer close the block early and inject HTML or MDX into the page.

- [`510487d`](https://github.com/graphql-markdown/graphql-markdown/commit/510487d9ca9cd7fb206feca9fd45f1f3bbee4d5f) - Security fix (GHSA-6m8m-x9vx-3f84): the built-in "Directives" section now escapes `customDirective` descriptor output with `escapeMDX`, as the description slot already did. Before, a descriptor that put schema values in its text, such as the documented `directiveDescriptor` helper, let a schema author inject HTML, JSX or MDX expressions into the generated page. Descriptor output that relied on being printed as raw MDX is now shown as text.

- [`9383078`](https://github.com/graphql-markdown/graphql-markdown/commit/93830782bb090c7cfe82004ce09e0a5702868d44) - Security fix (GHSA-f7q8-26cc-xx7r): a scalar's `@specifiedBy` URL is now printed only when it is an absolute `http:` or `https:` URL, and it reaches the formatter in its normalized form, with characters such as `"`, `<`, `>` and spaces percent-encoded. Before, the raw schema value went into the generated page, letting a schema author inject HTML or MDX. Any other value, such as a `javascript:` URL or text that is not a URL, now prints no specification link.

- [#3602](https://github.com/graphql-markdown/graphql-markdown/pull/3602) [`f4da8ad`](https://github.com/graphql-markdown/graphql-markdown/commit/f4da8ad30fce5c9e001d082f0580a15968b6fd70) - Print field and argument names without a link when `docOptions.sectionHeaderId` is `false`, instead of a dead `#` link that jumped to the top of the page.
- Updated dependencies [[`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c), [`96c28b8`](https://github.com/graphql-markdown/graphql-markdown/commit/96c28b8add8c3ef38f5e884baec3b7d02134733c), [`9383078`](https://github.com/graphql-markdown/graphql-markdown/commit/93830782bb090c7cfe82004ce09e0a5702868d44), [`d368bb7`](https://github.com/graphql-markdown/graphql-markdown/commit/d368bb793526bf4f0f408d288e3dbfbf62341c20), [`51806c8`](https://github.com/graphql-markdown/graphql-markdown/commit/51806c83d6606cf46ee2de44ed6661916570f608), [`c95aef8`](https://github.com/graphql-markdown/graphql-markdown/commit/c95aef84c89655c4b3918de80daa010058f4d1f0), [`8876620`](https://github.com/graphql-markdown/graphql-markdown/commit/8876620093a2d13ba0f11d6f9bee20cada9de941)]:
  - @graphql-markdown/types@1.18.0
  - @graphql-markdown/formatters@1.2.3
  - @graphql-markdown/utils@1.14.3
  - @graphql-markdown/graphql@1.3.6

## 1.19.4 - 2026-11-15

Released in [GraphQL-Markdown 1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0).

## 1.19.3 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

## 1.19.2 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

## 1.19.1 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 1.19.0 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

## 1.18.0 - 2026-09-17

Released in [GraphQL-Markdown 1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0).

## 1.17.0 - 2026-09-04

Released in [GraphQL-Markdown 1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0).

## 1.16.2 - 2026-08-30

Released in [GraphQL-Markdown 1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2).

## 1.16.1 - 2026-08-20

Released in [GraphQL-Markdown 1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1).

## 1.16.0 - 2026-05-31

Released in [GraphQL-Markdown 1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0).

## 1.15.0 - 2026-04-10

Released in [GraphQL-Markdown 1.34.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.34.0).

- Print event implementations (`PrintCodeEvent`, `PrintTypeEvent`, `BeforeComposePageTypeEvent`) moved to `@graphql-markdown/printer-legacy`.
