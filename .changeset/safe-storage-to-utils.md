---
"@graphql-markdown/utils": minor
"@graphql-markdown/diff": patch
---

The schema-agnostic reference storage helpers now live in `@graphql-markdown/utils`: `ensureSafeDir` (folder safety check returning `safe`, `tightened` or `unsafe`), the `DirSafety` type and `writeFileAtomically`. `@graphql-markdown/diff` keeps exporting `ensureSafeDir`, `DirSafety` and `writeReferenceAtomically`, so existing consumers are unaffected.
