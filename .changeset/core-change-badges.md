---
"@graphql-markdown/core": minor
"@graphql-markdown/types": minor
---

Show "new" and "updated" badges on the types and members changed in the latest schema version when `changelog.badges` is `true`. Needs changelog entries that report the `changePath` and `category` of their changes: the default diff and `@graphql-markdown/diff-inspector` both do, a custom diff module must too.
