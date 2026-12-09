---
"@graphql-markdown/diff": patch
"@graphql-markdown/types": patch
"@graphql-markdown/core": patch
---

`checkSchemaChanges` keeps saving a missing schema reference unless called with `{ saveMissingReference: false }`, as it did before this release, and logs a deprecation warning once per process when it does: a future version will stop saving it. Pass `{ saveMissingReference: false }` and call `updateSchemaReference` after a successful run. Core passes it, so its behaviour is unchanged.
