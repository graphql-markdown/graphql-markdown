---
"@graphql-markdown/changelog": minor
"@graphql-markdown/core": minor
"@graphql-markdown/types": minor
---

`changelog.badges` can now cover a whole release instead of only the newest changelog entry. Set `badges: { latest: "release", includeUnreleased: true }` to badge every change since the last release, plus the changes committed after it. A "release" is the newest git tag reachable from HEAD, so this needs git tags; `badges: true` keeps the previous behaviour.
