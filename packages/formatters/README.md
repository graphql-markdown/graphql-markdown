# @graphql-markdown/formatters

[![Latest Version](https://img.shields.io/npm/v/@graphql-markdown/formatters?style=flat)](https://www.npmjs.com/package/@graphql-markdown/formatters)
[![JSR](https://jsr.io/badges/@graphql-markdown/formatters)](https://jsr.io/@graphql-markdown/formatters)
[![GitHub License](https://img.shields.io/github/license/graphql-markdown/graphql-markdown?style=flat)](https://raw.githubusercontent.com/graphql-markdown/graphql-markdown/main/LICENSE)
[![Technical Debt](https://sonarcloud.io/api/project_badges/measure?project=graphql-markdown_formatters&metric=sqale_index)](https://sonarcloud.io/summary/new_code?id=graphql-markdown_formatters)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=graphql-markdown_formatters&metric=coverage)](https://sonarcloud.io/summary/new_code?id=graphql-markdown_formatters)
[![Mutation Score](https://img.shields.io/endpoint?label=mutation%20score&style=flat&url=https%3A%2F%2Fbadge-api.stryker-mutator.io%2Fgithub.com%2Fgraphql-markdown%2Fgraphql-markdown%2Fmain%3Fmodule%3Dformatters)](https://dashboard.stryker-mutator.io/reports/github.com/graphql-markdown/graphql-markdown/main?module=formatters)

Framework formatter presets for [GraphQL-Markdown](https://graphql-markdown.dev).

It provides ready-to-use formatter presets for popular documentation frameworks. Each formatter lives in its own package subpath.

## Installation

```shell
npm install @graphql-markdown/formatters
```

## Usage

Set the formatter in your GraphQL-Markdown configuration:

```yaml
schema: ./schema.graphql
extensions:
  graphql-markdown:
    rootPath: ./docs
    baseURL: api
    formatter: "@graphql-markdown/formatters/docusaurus"
```

Or call it from code:

```ts
import { runGraphQLMarkdown } from "@graphql-markdown/cli";

await runGraphQLMarkdown({
  schema: "./schema.graphql",
  rootPath: "./docs",
  baseURL: "api",
  formatter: "@graphql-markdown/formatters/docusaurus",
});
```

## Supported formatters

Each formatter has its own setup guide:

| Framework          | Package Path                              | Documentation                     |
| ------------------ | ----------------------------------------- | --------------------------------- |
| Astro Starlight    | `@graphql-markdown/formatters/starlight`  | [Guide](src/starlight/README.md)  |
| DocFX              | `@graphql-markdown/formatters/docfx`      | [Guide](src/docfx/README.md)      |
| Docusaurus         | `@graphql-markdown/formatters/docusaurus` | [Guide](src/docusaurus/README.md) |
| HonKit             | `@graphql-markdown/formatters/honkit`     | [Guide](src/honkit/README.md)     |
| Docsify            | `@graphql-markdown/formatters/docsify`    | [Guide](src/docsify/README.md)    |
| Hugo               | `@graphql-markdown/formatters/hugo`       | [Guide](src/hugo/README.md)       |
| Zola               | `@graphql-markdown/formatters/zola`       | [Guide](src/zola/README.md)       |
| mdBook             | `@graphql-markdown/formatters/mdbook`     | [Guide](src/mdbook/README.md)     |
| YARD               | `@graphql-markdown/formatters/yard`       | [Guide](src/yard/README.md)       |
| Generic MDX        | `@graphql-markdown/formatters/mdx`        | [Guide](src/mdx/README.md)        |
| MkDocs             | `@graphql-markdown/formatters/mkdocs`     | [Guide](src/mkdocs/README.md)     |
| Next.js + Fumadocs | `@graphql-markdown/formatters/fumadocs`   | [Guide](src/fumadocs/README.md)   |
| Vocs               | `@graphql-markdown/formatters/vocs`       | [Guide](src/vocs/README.md)       |

## Custom formatter

For a framework not listed above, create a custom MDX module. The [Formatter reference](https://graphql-markdown.dev/docs/reference/formatter) covers the full formatter contract, the `formatMDXDetails` `\r` delimiter invariant, and how to extend a preset.

## Documentation

- [Integration with frameworks](https://graphql-markdown.dev/docs/guides/other-frameworks)
- [Settings reference](https://graphql-markdown.dev/docs/reference/settings)

## Contributing

### Add a new formatter

1. Create the formatter module at `src/<name>/index.ts`.
2. Create documentation at `src/<name>/README.md`.
3. Export the formatter from `src/index.ts`.
4. Add a package subpath export for `./<name>` in `package.json` under `exports`.
5. Add unit tests in `tests/unit/<name>/index.test.ts`.

### Formatter contract

A formatter module exports `createMDXFormatter` and any subset of the standard formatter functions:

- `formatMDXBadge`
- `formatMDXAdmonition`
- `formatMDXBullet`
- `formatMDXDetails`
- `formatMDXFrontmatter`
- `formatMDXLink`
- `formatMDXNameEntity`
- `formatMDXPermalink`
- `formatMDXSpecifiedByLink`

Optional exports are `formatMDXTitle` (a visible page title printed after the front matter), `mdxDeclaration`, `mdxExtension`, and lifecycle hooks.

For the full contract, type signatures, and the `formatMDXDetails` `\r` delimiter invariant, see the [Formatter reference](https://graphql-markdown.dev/docs/reference/formatter).

### Testing checklist

Add tests that verify:

1. Each formatter function output for representative inputs.
2. `createMDXFormatter` returns all required formatter methods.
3. Framework-specific behavior and edge cases (for example link extension mapping, frontmatter behavior, empty title fallback).

Run targeted tests while you develop:

```shell
cd packages/formatters
bun run test:unit -- tests/unit/<name>/index.test.ts
```

Run package checks before opening a PR:

```shell
cd packages/formatters
bun run lint
bun run prettier
bun run test:unit
```

To validate the whole repository, run this from the repository root:

```shell
cd /path/to/graphql-markdown
bun run test
```

## License

GraphQL-Markdown packages are 100% free and open-source, under the [MIT license](https://github.com/graphql-markdown/graphql-markdown/blob/main/LICENSE).

This package is [Treeware](https://treeware.earth). If you use it in production, then we ask that you [**buy the world a tree**](https://plant.treeware.earth/graphql-markdown/graphql-markdown) to thank us for our work. By contributing to the Treeware forest, you'll be creating employment for local families and restoring wildlife habitats.
