---
"@graphql-markdown/changelog": minor
"@graphql-markdown/types": minor
---

Add the `changelog.badges` option and `buildChangeBadgeIndex`, which finds the types and members that are new or updated in the latest schema version, using the structured change path and category of the diff module. The git history cache is rebuilt once, as cached entries lack them.
