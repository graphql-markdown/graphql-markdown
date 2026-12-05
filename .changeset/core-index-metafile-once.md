---
"@graphql-markdown/core": patch
---

Generate each category's index metafile (`_category_.yml`, `_index.md`, …) once per folder instead of once for every type in it, which removes redundant concurrent writes of the same file on large schemas.
