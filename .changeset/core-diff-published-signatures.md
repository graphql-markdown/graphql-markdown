---
"@graphql-markdown/core": patch
---

Deprecate `hasChanges`, `updateSchemaReference` and `checkSchemaDifferences` in favor of `checkSchemaChanges`, `refreshSchemaReference` and `getSchemaDifferences`, which take the object form of `diffMethod`. The deprecated functions keep their parameters and results. Only code that imports them is concerned; configuration files are not.
