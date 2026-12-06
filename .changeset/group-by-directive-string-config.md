---
"@graphql-markdown/core": patch
"@graphql-markdown/types": patch
---

`groupByDirective` now accepts the `@directive(field|=fallback)` string in configuration files and framework options, not only on the command line. An invalid string now fails with an error instead of being ignored.
