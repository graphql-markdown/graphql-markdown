---
"@graphql-markdown/core": minor
---

`diffMethod` now gates generation: with `SCHEMA-DIFF` or `SCHEMA-HASH`, an unchanged schema skips generation when the output folder already contains files, and logs `No changes detected in schema "...": documentation not regenerated. Use --force to regenerate.` The reference is saved after each successful generation only. A custom `outputAdapter` is never skipped, and `--force`, `FORCE` and `NONE` always regenerate.

`generateDocFromSchema` now resolves with a `GenerationOutcome` (`pages`, `noSchema`, `postError`, `skipped`), exported as a type.

⚠️ Breaking change: with `SCHEMA-DIFF` or `SCHEMA-HASH`, an unchanged schema now skips generation. After a settings-only change (formatter, hierarchy...), run with `--force`. Existing saved hashes also change once (see `@graphql-markdown/diff`), so the first run after upgrading regenerates.
