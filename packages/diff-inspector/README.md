# @graphql-markdown/diff-inspector

[![Latest Version](https://img.shields.io/npm/v/@graphql-markdown/diff-inspector?style=flat)](https://www.npmjs.com/package/@graphql-markdown/diff-inspector)
[![JSR](https://jsr.io/badges/@graphql-markdown/diff-inspector)](https://jsr.io/@graphql-markdown/diff-inspector)
[![GitHub License](https://img.shields.io/github/license/graphql-markdown/graphql-markdown?style=flat)](https://raw.githubusercontent.com/graphql-markdown/graphql-markdown/main/LICENSE)

A [GraphQL Inspector](https://the-guild.dev/graphql/inspector) based diff module for GraphQL-Markdown, with configurable diff rules. Implements the full pluggable diff module contract, so [`@graphql-markdown/core`](https://www.npmjs.com/package/@graphql-markdown/core) can skip documentation regeneration when nothing relevant changed.

It reuses the schema reference storage of [`@graphql-markdown/diff`](https://www.npmjs.com/package/@graphql-markdown/diff) (same folder layout and safety checks), so switching between the two modules does not force a regeneration.

## Installation

```shell
npm install @graphql-markdown/diff-inspector
```

## Usage

```js
// docusaurus.config.js, in the plugin options
diffMethod: {
  module: "@graphql-markdown/diff-inspector",
  method: "SCHEMA-DIFF",
  options: {
    rules: ["ignoreDescriptionChanges", "ignoreDirectives"],
    config: { directives: ["internal"] },
  },
},
```

### Options

- `rules` — the Inspector rule names to apply to the detected changes. Valid rules (Inspector v8): `ignoreDescriptionChanges`, `safeUnreachable`, `suppressRemovalOfDeprecatedField`, `dangerousBreaking`, `simplifyChanges`, `ignoreDirectives`. An unknown rule throws.
- `config` — rule-specific configuration. The `ignoreDirectives` rule requires `config.directives`, a list of directive names whose changes are ignored.

Only the `SCHEMA-DIFF` method is supported.

## Documentation

- [Configuration Options](https://graphql-markdown.dev/docs/reference/settings)

## License

GraphQL-Markdown packages are 100% free and open-source, under the [MIT license](https://github.com/graphql-markdown/graphql-markdown/blob/main/LICENSE).

This package is [Treeware](https://treeware.earth). If you use it in production, then we ask that you [**buy the world a tree**](https://plant.treeware.earth/graphql-markdown/graphql-markdown) to thank us for our work. By contributing to the Treeware forest, you'll be creating employment for local families and restoring wildlife habitats.
