---
"@graphql-markdown/cli": patch
---

Fix watch mode (`--watch`) staying stopped when a fix was saved just before the watch process exited. That process exits only when its first run fails, at the start of the command or after a restart; a later run that fails keeps watching. After a failed first run, the command waits for a change and starts again, or exits if it has no file to wait for.
