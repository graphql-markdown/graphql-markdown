---
"@graphql-markdown/changelog": minor
"@graphql-markdown/git-diff": minor
"@graphql-markdown/types": minor
---

New package: `@graphql-markdown/git-diff` provides the `git` source of the new schema changelog: it reads the history of committed SDL schema files and compares the revisions. With the `git` source (default), install both `@graphql-markdown/changelog` and `@graphql-markdown/git-diff`. The `snapshot` source needs only `@graphql-markdown/changelog`. Add the `GitDiffModule`, `GitHistoryOptions` and `GitHistory` types.
