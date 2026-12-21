---
"@graphql-markdown/core": minor
---

⚠️ Breaking change: `@graphql-markdown/diff` is loaded only when you declare it with the object form `diffMethod: { module: "@graphql-markdown/diff", method: "SCHEMA-DIFF" }`. The legacy string forms `diffMethod: "SCHEMA-DIFF"` and `diffMethod: "SCHEMA-HASH"` no longer map to that module: they do no comparison, the documentation is always generated, and one deprecation warning per run links to the [upgrade guide](https://graphql-markdown.dev/docs/guides/upgrade-1-47). `"NONE"` and `"FORCE"` keep working with no warning.

`@graphql-markdown/diff` is also removed from the optional peer dependencies of `@graphql-markdown/core`: install it yourself when you configure it.
