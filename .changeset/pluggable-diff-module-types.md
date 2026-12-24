---
"@graphql-markdown/types": minor
---

Add the pluggable diff module contract: new `DiffModule`, `SchemaChange`, and `DiffMethodConfig` types. `diffMethod` now also accepts an object form (`DiffMethodConfig`) to configure a diff module, in addition to the existing string values. TypeScript code which reads `diffMethod` as a string must check `typeof diffMethod === "string"` first.
