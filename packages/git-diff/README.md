# @graphql-markdown/git-diff

[![Latest Version](https://img.shields.io/npm/v/@graphql-markdown/git-diff?style=flat)](https://www.npmjs.com/package/@graphql-markdown/git-diff)
[![JSR](https://jsr.io/badges/@graphql-markdown/git-diff)](https://jsr.io/@graphql-markdown/git-diff)
[![GitHub License](https://img.shields.io/github/license/graphql-markdown/graphql-markdown?style=flat)](https://raw.githubusercontent.com/graphql-markdown/graphql-markdown/main/LICENSE)

The git support of the [GraphQL-Markdown](https://graphql-markdown.dev) schema changelog: it reads the history of committed SDL schema files and compares the revisions. It reads the repository in pure JavaScript, so no git executable is needed.

Install it next to [`@graphql-markdown/changelog`](https://www.npmjs.com/package/@graphql-markdown/changelog) for the `git` source, which is the default. The `snapshot` source does not need it.

It is not a diff module: it cannot be set in `diffMethod` or `changelog.diff`. Use [`@graphql-markdown/diff`](https://www.npmjs.com/package/@graphql-markdown/diff) or [`@graphql-markdown/diff-inspector`](https://www.npmjs.com/package/@graphql-markdown/diff-inspector) there.

## Installation

```shell
npm install @graphql-markdown/changelog @graphql-markdown/git-diff
```

## Usage

The package needs no configuration of its own. Set the [`changelog`](https://graphql-markdown.dev/docs/reference/settings#changelog) option, see [Publish a schema changelog](https://graphql-markdown.dev/docs/guides/schema-changelog).

## Documentation

- [Publish a schema changelog](https://graphql-markdown.dev/docs/guides/schema-changelog)
- [Configuration Options](https://graphql-markdown.dev/docs/reference/settings)

## License

GraphQL-Markdown packages are 100% free and open-source, under the [MIT license](https://github.com/graphql-markdown/graphql-markdown/blob/main/LICENSE).

This package is [Treeware](https://treeware.earth). If you use it in production, then we ask that you [**buy the world a tree**](https://plant.treeware.earth/graphql-markdown/graphql-markdown) to thank us for our work. By contributing to the Treeware forest, you'll be creating employment for local families and restoring wildlife habitats.
