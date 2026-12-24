---
"@graphql-markdown/core": patch
---

Deprecate `parseDeprecatedDocOptions` and `parseDeprecatedPrintTypeOptions` of `@graphql-markdown/core/config`. They always return an empty object: remove the calls, no replacement is needed.
