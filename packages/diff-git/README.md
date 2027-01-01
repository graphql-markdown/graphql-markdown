# @graphql-markdown/diff-git

[![Latest Version](https://img.shields.io/npm/v/@graphql-markdown/diff-git?style=flat)](https://www.npmjs.com/package/@graphql-markdown/diff-git)
[![JSR](https://jsr.io/badges/@graphql-markdown/diff-git)](https://jsr.io/@graphql-markdown/diff-git)
[![GitHub License](https://img.shields.io/github/license/graphql-markdown/graphql-markdown?style=flat)](https://raw.githubusercontent.com/graphql-markdown/graphql-markdown/main/LICENSE)

The git support of the [GraphQL-Markdown](https://graphql-markdown.dev) schema changelog: it reads the history of committed SDL schema files and compares the revisions. It reads the repository in pure JavaScript, so no git executable is needed.

Install it next to [`@graphql-markdown/changelog`](https://www.npmjs.com/package/@graphql-markdown/changelog) for the `git` source, which is the default. The `snapshot` source does not need it.

It is also a diff module for CI: set it in [`diffMethod`](https://graphql-markdown.dev/docs/reference/settings#diffmethod) to skip generation when the schema did not change since a git revision. It cannot be set in `changelog.diff`, which needs a module that compares two schemas.

## Installation

```shell
npm install @graphql-markdown/changelog @graphql-markdown/diff-git
```

For `diffMethod` only, `changelog` is not needed:

```shell
npm install @graphql-markdown/diff-git
```

## Usage

For the changelog, the package needs no configuration of its own. Set the [`changelog`](https://graphql-markdown.dev/docs/reference/settings#changelog) option, see [Publish a schema changelog](https://graphql-markdown.dev/docs/guides/schema-changelog).

As a diff module, set `ref` to the revision the existing docs were built from:

```js
diffMethod: {
  module: "@graphql-markdown/diff-git",
  method: "SCHEMA-DIFF",
  options: { ref: "origin/main" },
},
```

See [compare with a git revision](https://graphql-markdown.dev/docs/customize/custom-diff-module#compare-with-a-git-revision-with-diff-git).

## Documentation

- [Publish a schema changelog](https://graphql-markdown.dev/docs/guides/schema-changelog)
- [Configuration Options](https://graphql-markdown.dev/docs/reference/settings)

## License

GraphQL-Markdown packages are 100% free and open-source, under the [MIT license](https://github.com/graphql-markdown/graphql-markdown/blob/main/LICENSE).

This package is [Treeware](https://treeware.earth). If you use it in production, then we ask that you [**buy the world a tree**](https://plant.treeware.earth/graphql-markdown/graphql-markdown) to thank us for our work. By contributing to the Treeware forest, you'll be creating employment for local families and restoring wildlife habitats.
