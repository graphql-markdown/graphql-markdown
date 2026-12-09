---
"@graphql-markdown/diff": minor
---

The schema hash and the saved `SCHEMA-DIFF` reference now include applied directives, so a directive-only change (used by `groupByDirective`, `--only` and `--skip`) is detected.

⚠️ Breaking change: existing saved hashes change once, so the first run after upgrading regenerates the documentation.

`updateSchemaReference` writes the reference after a successful generation (core calls it). `checkSchemaChanges` accepts `{ saveMissingReference: false }` to only compare; see the separate deprecation note.
