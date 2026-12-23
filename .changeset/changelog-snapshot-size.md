---
"@graphql-markdown/changelog": patch
---

Raise the snapshot entry size limit from 1 MiB to 16 MiB, so large schemas keep their baseline. `gqlmd changelog update` now fails with an error, without writing, when the new entry would exceed the limit or the newest entry file already does.
