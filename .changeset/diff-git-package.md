---
"@graphql-markdown/changelog": minor
"@graphql-markdown/diff-git": minor
"@graphql-markdown/types": minor
---

New package: `@graphql-markdown/diff-git` provides the `git` source of the new schema changelog: it reads the history of committed SDL schema files and compares the revisions. With the `git` source (default), install both `@graphql-markdown/changelog` and `@graphql-markdown/diff-git`. The `snapshot` source needs only `@graphql-markdown/changelog`. Add the `DiffGitModule`, `GitHistoryOptions` and `GitHistory` types.
