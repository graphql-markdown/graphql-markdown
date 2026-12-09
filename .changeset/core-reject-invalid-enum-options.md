---
"@graphql-markdown/core": patch
---

Fix: a typo in the `hierarchy` or `deprecated` option now fails with a clear error instead of silently using the default.

```text
Error: Invalid "hierarchy" value "entty": expected api, entity or flat.
```
