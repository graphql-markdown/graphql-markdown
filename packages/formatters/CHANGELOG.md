# Changelog

Versions of `@graphql-markdown/formatters`. Each version links to the GraphQL-Markdown release that shipped it; see the [full changelog](https://github.com/graphql-markdown/graphql-markdown/blob/main/CHANGELOG.md) for everything else.

## 1.5.0

### Minor Changes

- [#3811](https://github.com/graphql-markdown/graphql-markdown/pull/3811) [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2) - Formatters can export `transformRenderedPage` to rewrite a page in memory before it is written. The `mdx`, `mkdocs`, `mdbook`, `yard` and `docfx` presets now use it for their link rewriting, `uid` rewriting and YARD conversion instead of reading every page back and writing it a second time, which halves the writes for these presets.
  
  ⚠️ Breaking change: `mdx`, `mkdocs`, `mdbook` and `yard` no longer export `afterRenderTypeEntitiesHook`, and the `docfx` one no longer rewrites the page (it only maintains `toc.yml`); a custom formatter that re-exported them should export `transformRenderedPage` instead.

### Patch Changes

- [#3869](https://github.com/graphql-markdown/graphql-markdown/pull/3869) [`ea6a969`](https://github.com/graphql-markdown/graphql-markdown/commit/ea6a9694e2d23a6eb4fd621a4a546789a136f7e0) - Declare `@graphql-markdown/core` 1.29 or later as an optional peer dependency: the presets' page rewriting (`transformRenderedPage`) needs it, so package managers now warn when formatters is upgraded without core.

- [#3893](https://github.com/graphql-markdown/graphql-markdown/pull/3893) [`5a630c8`](https://github.com/graphql-markdown/graphql-markdown/commit/5a630c89ac0141598d811f8674fd4a80a9e6145a) - The `afterRenderTypeEntitiesHook` export of the `mdx`, `mkdocs`, `mdbook` and `yard` presets works again, as a deprecated alias of `transformRenderedPage` that logs a warning once. Custom formatters re-exporting it keep working; core skips the alias when the module also exports a `transformRenderedPage`, so pages are not transformed twice.

- [#3870](https://github.com/graphql-markdown/graphql-markdown/pull/3870) [`b5c555a`](https://github.com/graphql-markdown/graphql-markdown/commit/b5c555a50b5eb48701f6fe644134e5b7319fc1ad) - Formatters built from a preset's `createMDXFormatter()` keep the preset's page rewriting (links for mdx, mkdocs and mdbook, YARD conversion, DocFX `uid`s).

- [#3875](https://github.com/graphql-markdown/graphql-markdown/pull/3875) [`b32f76d`](https://github.com/graphql-markdown/graphql-markdown/commit/b32f76d2a1186f6b80d288b1e887eda984063b52) - Include the LICENSE file in the published package.
- Updated dependencies [[`d987312`](https://github.com/graphql-markdown/graphql-markdown/commit/d987312ada490025a8937283093601b56f4d7998), [`f0fc4ee`](https://github.com/graphql-markdown/graphql-markdown/commit/f0fc4ee3396c2e4001675dfb5efed91d73797ce2), [`d0f194e`](https://github.com/graphql-markdown/graphql-markdown/commit/d0f194e9f8a5a4976eb0d06153b2cc9cbe72ae0e), [`1aa0112`](https://github.com/graphql-markdown/graphql-markdown/commit/1aa01129c83e0f74edfff9b35b3ab7b3ba067960), [`0fd1c67`](https://github.com/graphql-markdown/graphql-markdown/commit/0fd1c67f4d97bedd3acc1896a2091323d34d4892), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`c1bed1a`](https://github.com/graphql-markdown/graphql-markdown/commit/c1bed1a9f68681f6c0831e3d88c8d6c72b0e9d52), [`9ada295`](https://github.com/graphql-markdown/graphql-markdown/commit/9ada295fdc8ece466dc9604318183e9ca10f9333), [`f553fdb`](https://github.com/graphql-markdown/graphql-markdown/commit/f553fdbda1f0e4d3226930e69a87df92235696a7), [`b179d6e`](https://github.com/graphql-markdown/graphql-markdown/commit/b179d6e06090f8d2a9113a2717cfd1d11462ef86), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`b9b5fe7`](https://github.com/graphql-markdown/graphql-markdown/commit/b9b5fe780e86462c2015640b681de3f1acf1a764), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`26618d7`](https://github.com/graphql-markdown/graphql-markdown/commit/26618d77bcd5c2db44164fcadb8eb0df3a6407a7), [`2dadb3e`](https://github.com/graphql-markdown/graphql-markdown/commit/2dadb3e614b25e4ddf1875700c4210080340f323), [`11fedc1`](https://github.com/graphql-markdown/graphql-markdown/commit/11fedc1b69472fdadf67acf1a209633e21efc93a), [`5a630c8`](https://github.com/graphql-markdown/graphql-markdown/commit/5a630c89ac0141598d811f8674fd4a80a9e6145a), [`388baec`](https://github.com/graphql-markdown/graphql-markdown/commit/388baec51c07e204699d5544f4a34e6424d40da2), [`f7bed2f`](https://github.com/graphql-markdown/graphql-markdown/commit/f7bed2f3eeb318c604eaafc892c1a09a9b1a3ff5), [`1feb6a0`](https://github.com/graphql-markdown/graphql-markdown/commit/1feb6a0e24d621993ee7a4955c057e53d69facf4), [`9febdd1`](https://github.com/graphql-markdown/graphql-markdown/commit/9febdd176fcda9ed11fdcda96fc1d97ed619396d), [`c331db0`](https://github.com/graphql-markdown/graphql-markdown/commit/c331db0976ec94dc2b98373da45970095ea8d4f7), [`348549d`](https://github.com/graphql-markdown/graphql-markdown/commit/348549d3493f646f7cc793f9edbe29e3bff19742), [`216db33`](https://github.com/graphql-markdown/graphql-markdown/commit/216db33c1aff7cbc8e3ee68a5d1d7bea67b3ecad), [`77c1e3f`](https://github.com/graphql-markdown/graphql-markdown/commit/77c1e3f8c2ff3bf08cf66f5d842e32bc9461d9e5), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`0e51b4c`](https://github.com/graphql-markdown/graphql-markdown/commit/0e51b4cb79e46c97e9bfa9647d7438b58cd28541), [`bec41b0`](https://github.com/graphql-markdown/graphql-markdown/commit/bec41b04646df6ad5827ac06c3b098ca00c1dae0), [`38328d6`](https://github.com/graphql-markdown/graphql-markdown/commit/38328d6141a730991a0781f038e4d14c41b7c24c), [`e00513f`](https://github.com/graphql-markdown/graphql-markdown/commit/e00513f262bc276fdf61b8f6655ae22ea6dfa23d), [`cb93ee4`](https://github.com/graphql-markdown/graphql-markdown/commit/cb93ee42e78a77c21f96d38aed2f1264025b5bf3), [`fe52af8`](https://github.com/graphql-markdown/graphql-markdown/commit/fe52af83969fe0cc3a44ed2f8972dd53bbbc6249), [`225b1be`](https://github.com/graphql-markdown/graphql-markdown/commit/225b1be7960e8bb7d9ab1b4cc26730ff3b07feaa), [`5219a42`](https://github.com/graphql-markdown/graphql-markdown/commit/5219a4280291b54681a6202d293f53626d064e8c), [`5bbdbaa`](https://github.com/graphql-markdown/graphql-markdown/commit/5bbdbaae40dd396c69b3fb8e30e131c9707b89ac)]:
  - @graphql-markdown/core@1.29.0
  - @graphql-markdown/types@1.20.0
  - @graphql-markdown/helpers@1.2.10
  - @graphql-markdown/utils@1.15.0
  - @graphql-markdown/logger@1.1.9

## 1.4.1

### Patch Changes

- [#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782) [`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6) - The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.
- Updated dependencies [[`19b628f`](https://github.com/graphql-markdown/graphql-markdown/commit/19b628fcc7d57b49293c169270eb3d8be2915ed6)]:
  - @graphql-markdown/helpers@1.2.9
  - @graphql-markdown/logger@1.1.8
  - @graphql-markdown/types@1.19.1
  - @graphql-markdown/utils@1.14.6

## 1.4.0

### Minor Changes

- [#3766](https://github.com/graphql-markdown/graphql-markdown/pull/3766) [`407542b`](https://github.com/graphql-markdown/graphql-markdown/commit/407542bb9418cf8fa357b9316d5d0e51ca45a979) - Add YARD formatter preset (`@graphql-markdown/formatters/yard`) and accept `yard` as a formatter value in CLI telemetry. The scaffolder can wire YARD projects.

### Patch Changes

- [#3734](https://github.com/graphql-markdown/graphql-markdown/pull/3734) [`623c79a`](https://github.com/graphql-markdown/graphql-markdown/commit/623c79ad355af706080e48807cfc59d57076433c) - HonKit callouts now quote every line of their text, so multi-line text such as a deprecation reason stays inside the callout instead of rendering below it.

## 1.3.1

### Patch Changes

- Updated dependencies [[`1f860eb`](https://github.com/graphql-markdown/graphql-markdown/commit/1f860eb10a3e522f5ccc9718c05efea95df4dc53), [`074bd7c`](https://github.com/graphql-markdown/graphql-markdown/commit/074bd7c388f687c2efb8d928ba9c62732bf581a2)]:
  - @graphql-markdown/helpers@1.2.8
  - @graphql-markdown/utils@1.14.5

## 1.3.0

### Minor Changes

- [#3668](https://github.com/graphql-markdown/graphql-markdown/pull/3668) [`8152a72`](https://github.com/graphql-markdown/graphql-markdown/commit/8152a72e53a35a6daa8e76ee75722fabfb6a196c) - Add docsify formatter preset (`@graphql-markdown/formatters/docsify`) and accept `docsify` as a formatter value in CLI telemetry. The scaffolder can wire Docsify projects.

- [#3667](https://github.com/graphql-markdown/graphql-markdown/pull/3667) [`9a3b479`](https://github.com/graphql-markdown/graphql-markdown/commit/9a3b479b10338f40612a779c022b685cd1a50998) - Add zola formatter preset. The scaffolder can wire Zola projects.

### Patch Changes

- [#3680](https://github.com/graphql-markdown/graphql-markdown/pull/3680) [`05ebd51`](https://github.com/graphql-markdown/graphql-markdown/commit/05ebd518ab487c8aa1ab4e76eabefa3de0825076) - The default admonition renders its text as Markdown, so inline code and links in deprecation reasons are no longer shown literally in CommonMark renderers.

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
- Updated dependencies [[`20ac5f5`](https://github.com/graphql-markdown/graphql-markdown/commit/20ac5f5e59c465dfd2db2aeb452ab9b0371fc145), [`d3bf5c6`](https://github.com/graphql-markdown/graphql-markdown/commit/d3bf5c6358c07fd1e857aa83e84f52eace8a9cd8), [`169ca39`](https://github.com/graphql-markdown/graphql-markdown/commit/169ca39cddd9ef95687065cb70f6ff15aad6e158)]:
  - @graphql-markdown/helpers@1.2.7
  - @graphql-markdown/types@1.19.0
  - @graphql-markdown/utils@1.14.4

## 1.2.3

### Patch Changes

- [#3601](https://github.com/graphql-markdown/graphql-markdown/pull/3601) [`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c) - Add the optional `formatMDXTitle` formatter function to print a visible page title after the front matter, for frameworks that do not render the front matter `title`. The DocFX preset uses it to print a `# Title` heading, so generated DocFX pages are no longer missing their title. The title is printed in a new `title` page section, after the front matter whatever the `frontMatter` option, so `print:beforeComposePageType` handlers can change or remove it. `title` is therefore a reserved section id: a decorator with the id `title` is now rejected like the other built-in section ids.

- [`9383078`](https://github.com/graphql-markdown/graphql-markdown/commit/93830782bb090c7cfe82004ce09e0a5702868d44) - Security fix (GHSA-f7q8-26cc-xx7r): `formatMDXSpecifiedByLink` now encodes the specification URL for where it is written. The shared MDX formatter and the Docusaurus formatter escape it as HTML character references inside the attribute, and the MkDocs and HonKit formatters percent-encode characters that could end a Markdown link or start markup. Before, a `"` in a scalar's `@specifiedBy` URL closed the attribute and let a schema author inject HTML or MDX into the generated page.

- [#3611](https://github.com/graphql-markdown/graphql-markdown/pull/3611) [`51806c8`](https://github.com/graphql-markdown/graphql-markdown/commit/51806c83d6606cf46ee2de44ed6661916570f608) - The HonKit preset now prints the visible `# Title` page heading with `formatMDXTitle` instead of appending it to the front matter. Line breaks in the title are still collapsed and surrounding whitespace trimmed. The heading is printed only once when the `frontMatter` option is `false`.

- [#3612](https://github.com/graphql-markdown/graphql-markdown/pull/3612) [`c95aef8`](https://github.com/graphql-markdown/graphql-markdown/commit/c95aef84c89655c4b3918de80daa010058f4d1f0) - The mdBook preset now prints the visible `# Title` page heading with `formatMDXTitle`; `formatMDXFrontmatter` only suppresses the front matter and returns an empty string.

- [#3610](https://github.com/graphql-markdown/graphql-markdown/pull/3610) [`8876620`](https://github.com/graphql-markdown/graphql-markdown/commit/8876620093a2d13ba0f11d6f9bee20cada9de941) - The Vocs preset now prints the visible `# Title` page heading with `formatMDXTitle` instead of appending it to the front matter. The heading now follows the MDX declaration, and is printed only once when the `frontMatter` option is `false`.
- Updated dependencies [[`3fab787`](https://github.com/graphql-markdown/graphql-markdown/commit/3fab787444d25e47fb88b4cbb015d662ca76df2c), [`96c28b8`](https://github.com/graphql-markdown/graphql-markdown/commit/96c28b8add8c3ef38f5e884baec3b7d02134733c)]:
  - @graphql-markdown/types@1.18.0
  - @graphql-markdown/utils@1.14.3
  - @graphql-markdown/helpers@1.2.6

## 1.2.2 - 2026-11-15

Released in [GraphQL-Markdown 1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0).

## 1.2.1 - 2026-10-29

Released in [GraphQL-Markdown 1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0).

## 1.2.0 - 2026-10-13

Released in [GraphQL-Markdown 1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0).

**Generic MDX preset.** `@graphql-markdown/formatters/mdx` writes framework-neutral `.mdx` pages: plain HTML, no components, and internal links relative to each page ([#3443](https://github.com/graphql-markdown/graphql-markdown/pull/3443)).

## 1.1.3 - 2026-10-10

Released in [GraphQL-Markdown 1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0).

## 1.1.2 - 2026-10-08

Released in [GraphQL-Markdown 1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

## 1.1.1 - 2026-09-17

Released in [GraphQL-Markdown 1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0).

## 1.1.0 - 2026-09-04

Released in [GraphQL-Markdown 1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0).

## 1.0.2 - 2026-08-30

Released in [GraphQL-Markdown 1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2).

## 1.0.1 - 2026-08-20

Released in [GraphQL-Markdown 1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1).

## 1.0.0 - 2026-05-31

Released in [GraphQL-Markdown 1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0).

Examples: `@graphql-markdown/formatters/hugo`, `@graphql-markdown/formatters/docusaurus`, `@graphql-markdown/formatters/starlight`.

formatter: "@graphql-markdown/formatters/hugo"
