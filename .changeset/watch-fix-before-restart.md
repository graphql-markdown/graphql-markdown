---
"@graphql-markdown/cli": patch
---

Fix watch mode (`--watch`) not starting again after a failed first run when the fix was saved just after the error. The first run is the one at the start of the command or after a restart.
