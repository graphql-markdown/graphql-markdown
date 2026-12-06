---
"@graphql-markdown/diff": minor
---

The schema hash and the saved `SCHEMA-DIFF` reference now use a canonical print of the schema: types, fields and arguments are sorted, and applied directives are included. Reordering definitions no longer changes the hash, while a change of applied directive does.

⚠️ Breaking change: existing saved hashes change once, so the first run after upgrading regenerates the documentation.

`checkSchemaChanges` now only compares and no longer writes the reference when it is missing (it reports a change). The reference is written by `updateSchemaReference`, which core calls after a successful generation.
