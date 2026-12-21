---
"@graphql-markdown/telemetry": patch
---

Add a sanitization rule for the new `changelog` config option: only its presence and `source` are reported, as an enum (`git`/`snapshot`). `since`, `labels`, `file` and `diff` are never sent, and unknown keys under `changelog` are dropped (the telemetry `object` rule now has a `strict` flag for this).
