---
"@graphql-markdown/telemetry": patch
---

Add a sanitization rule for the new `changelog` config option: `source` and `labels` are reported as enums (`git`/`snapshot`, `tags`/`dates`), `since` and `file` are masked (`<string>`, `<path>`), and `diff` is reported as presence only (`<object>`) — the diff module configuration is never sent.
