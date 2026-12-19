---
"@graphql-markdown/diff": minor
---

New exports for the pluggable diff module system: `getSchemaChanges`, `compareSchemas`, and `mapChangeToSchemaChange`, plus `resetUnloadableReferenceWarnings` (an unloadable reference now warns once per run instead of twice). The reference storage helpers are now public and documented with TSDoc.

`tmpDir` safety checks changed: the diff module now rejects unsafe `tmpDir` locations (`TOOL_BASE`) and only changes permissions (`allowChmod`) on the folders it manages.
