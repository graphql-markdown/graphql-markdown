---
"@graphql-markdown/utils": minor
"@graphql-markdown/diff": patch
"@graphql-markdown/diff-inspector": patch
---

Added the schema-agnostic reference storage helpers to `@graphql-markdown/utils`: `ensureSafeDir` (folder safety check returning a result with `safety` set to `safe`, `tightened` or `unsafe`), the `DirSafety` and `EnsureSafeDirResult` types and `writeFileAtomically`. `@graphql-markdown/diff` and `@graphql-markdown/diff-inspector` now use them internally. `ensureSafeDir`, `writeReferenceAtomically` and `DirSafety` remain exported from `@graphql-markdown/diff` as deprecated aliases.
