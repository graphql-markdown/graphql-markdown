---
"@graphql-markdown/core": patch
"@graphql-markdown/cli": patch
---

Fix watch mode (`--watch`) missing a file saved while the first generation was running: the pages stayed out of date until the next save.
