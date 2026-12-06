---
"@graphql-markdown/diff": minor
---

The schema hash and the saved `SCHEMA-DIFF` reference now include applied directives, so a directive-only change (used by `groupByDirective`, `--only` and `--skip`) is detected.

⚠️ Breaking change: existing saved hashes change once, so the first run after upgrading regenerates the documentation.

`checkSchemaChanges` now only compares and no longer writes the reference when it is missing (it reports a change). The reference is written by `updateSchemaReference`, which core calls after a successful generation.
