---
"@graphql-markdown/changelog": minor
---

Add an optional `ChangelogEntry.release` (the earliest tag reachable from HEAD that contains the entry), and export `getGitSource` and `GitSourceResult` so callers can tell "no tags" from "tags, none on an entry". The git history cache is rebuilt once automatically; `release` is independent of `changelog.labels`.
