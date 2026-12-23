---
"@graphql-markdown/types": minor
"@graphql-markdown/changelog": patch
"@graphql-markdown/core": patch
"@graphql-markdown/cli": patch
---

Define the contract of the optional `@graphql-markdown/changelog` package once, in `@graphql-markdown/types` (`ChangelogModule`, `ChangelogEntry`, `ChangelogResult`, the badge window types and `ChangelogDiffModule`), shared by the package, core and the CLI. `generateChangelog` and `updateSnapshot` now accept any diff module exporting `compareSchemas`.
