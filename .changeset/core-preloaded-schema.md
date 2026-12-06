---
"@graphql-markdown/core": patch
---

Internal: `generateDocFromSchema` accepts an already loaded schema, skipping the schema load while still emitting the load events.
