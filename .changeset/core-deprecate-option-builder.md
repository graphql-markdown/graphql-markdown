---
"@graphql-markdown/core": patch
---

Deprecate the `OptionBuilder` class of `@graphql-markdown/core/options/builder`. It still works, and will be removed in a future release. Only code that imports it is concerned; configuration files are not. Use `cliValue ?? configValue ?? defaultValue` instead. Unlike the builder, this does not copy arrays and objects: copy the result if you modify it.
