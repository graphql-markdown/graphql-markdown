---
"@graphql-markdown/changelog": minor
---

Add `ChangelogEntry.release` (the earliest tag, reachable from HEAD, that contains the entry commit; unset when untagged) and `getGitSource`, which also returns the `latestRelease` tag and whether any tag is reachable. The git history cache is rebuilt once, as cached entries lack the release.
