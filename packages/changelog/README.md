# @graphql-markdown/changelog

[![Latest Version](https://img.shields.io/npm/v/@graphql-markdown/changelog?style=flat)](https://www.npmjs.com/package/@graphql-markdown/changelog)
[![JSR](https://jsr.io/badges/@graphql-markdown/changelog)](https://jsr.io/@graphql-markdown/changelog)
[![GitHub License](https://img.shields.io/github/license/graphql-markdown/graphql-markdown?style=flat)](https://raw.githubusercontent.com/graphql-markdown/graphql-markdown/main/LICENSE)

A schema changelog for [GraphQL-Markdown](https://graphql-markdown.dev): it builds a "what changed in the API" history from **git** (for SDL schema files committed to the repository) or from **snapshots** (for remote schemas), and renders it as an MDX page through the active formatter.

Revisions are compared with the `compareSchemas` function of the module set in `changelog.diff`, not in `diffMethod` (see [`@graphql-markdown/diff`](https://www.npmjs.com/package/@graphql-markdown/diff) and [`@graphql-markdown/diff-inspector`](https://www.npmjs.com/package/@graphql-markdown/diff-inspector)). When `changelog.diff` is not set, the plain `@graphql-markdown/diff` comparison is used.

## Installation

For the git source (default), also install [`@graphql-markdown/git-diff`](https://www.npmjs.com/package/@graphql-markdown/git-diff):

```shell
npm install @graphql-markdown/changelog @graphql-markdown/git-diff
```

For the snapshot source, no git library is needed:

```shell
npm install @graphql-markdown/changelog
```

## Usage

```js
// docusaurus.config.js, in the plugin options
changelog: {
  source: "git",          // default; "snapshot" for remote schemas
  since: "v1.0.0",        // optional: oldest git ref to include (tag or commit sha)
  labels: "tags",         // entry label: tag pointing at the commit if any, else commit date
  diff: { /* optional, same shape as diffMethod; defaults to plain @graphql-markdown/diff */ },
},
```

### Git source (default)

Requires `@graphql-markdown/git-diff`, which reads the history in pure JavaScript: no git executable is needed. If it is missing, a warning shows the install command, and the changelog page is not written.

- Lists the commits touching the schema file(s), bounded by `since` and a maximum number of entries.
- Loads the schema at each revision (reads the schema files from the git objects, then `GraphQLFileLoader`) and diffs consecutive revisions with the diff module's `compareSchemas`.
- Entry = `{ ref, date, label?, changes }`. The label is the git tag pointing at the commit, or the commit date.
- Uncommitted working-tree changes are shown as an "Unreleased" entry (diff of HEAD vs the current schema), computed on every run and never cached.
- The committed history is cached in `tmpDir`, keyed by HEAD sha + config hash.
- Detects shallow clones and warns with the `fetch-depth: 0` fix.

### Snapshot source

- Reads entries from a committed folder (`changelog.file`, default `.graphql-markdown/changelog/`): one JSON file per entry (`<iso-date>-<hash>.json`), each holding the changes **and** the full SDL of that schema version.
- Each entry lists the entries it follows (`parents`). The next `updateSnapshot()` call compares with the ones nothing follows; after a merge of branches it records only what none of them has.

### Rendering

- `renderChangelog(entries, formatter)` generates an MDX page with entries grouped by criticality (breaking / dangerous / safe), newest entry first.
- All change messages and labels go through the same MDX escaping as descriptions; long messages are truncated to a maximum length.

## Documentation

- [Configuration Options](https://graphql-markdown.dev/docs/reference/settings)

## License

GraphQL-Markdown packages are 100% free and open-source, under the [MIT license](https://github.com/graphql-markdown/graphql-markdown/blob/main/LICENSE).

This package is [Treeware](https://treeware.earth). If you use it in production, then we ask that you [**buy the world a tree**](https://plant.treeware.earth/graphql-markdown/graphql-markdown) to thank us for our work. By contributing to the Treeware forest, you'll be creating employment for local families and restoring wildlife habitats.
