---
"@graphql-markdown/core": minor
---

Export `startWatchSession`, the engine behind watch mode: it runs the generation, then reruns it through a staging output adapter when local files change or a remote schema (polled) changes, skipping runs where neither the schema nor the settings changed. Also exports `createFileWatcher`, `createScheduler`, `DEFAULT_POLL_INTERVAL_SEC` and `MIN_POLL_INTERVAL_SEC`.
