---
"@graphql-markdown/cli": patch
---

`--watch` now exits its process when the first run fails, so the command waits for the next file change and starts again instead of hanging.
