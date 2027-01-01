---
"@graphql-markdown/changelog": minor
"@graphql-markdown/diff-git": minor
"@graphql-markdown/types": minor
---

New package: `@graphql-markdown/diff-git` provides the `git` source of the new schema changelog: it reads the history of committed SDL schema files and compares the revisions. With the `git` source (default), install both `@graphql-markdown/changelog` and `@graphql-markdown/diff-git`. The `snapshot` source needs only `@graphql-markdown/changelog`. Add the `DiffGitModule`, `GitHistoryOptions` and `GitHistory` types. It is also a diff module: set it in `diffMethod` with a `ref` to skip the generation in CI when the schema is the same as at that git revision and the docs already exist.
