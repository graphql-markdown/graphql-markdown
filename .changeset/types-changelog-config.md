---
"@graphql-markdown/types": minor
---

Add the `ChangelogConfig` type and the opt-in `changelog` option on `ConfigOptions`: `source` (`"git"` by default, or `"snapshot"`), `since` (oldest git ref to include), `labels` (`"tags"` by default, or `"dates"`), `diff` (a `DiffMethodConfig` object used to compare schema revisions) and `file` (the snapshot directory).
