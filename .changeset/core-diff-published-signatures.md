---
"@graphql-markdown/core": patch
---

Deprecate `hasChanges`, `updateSchemaReference` and `checkSchemaDifferences` in favor of `checkSchemaChanges`, `refreshSchemaReference` and `getSchemaDifferences`, which take the object form of `diffMethod`. The deprecated functions keep their parameters and results. Called with a method name, they need `@graphql-markdown/diff`, which core no longer installs. `new DiffCheckEvent(data, options)` is deprecated too: pass `new DiffCheckEvent(data, output, options)`. Only code that imports them is concerned; configuration files are not. See the [upgrade guide](https://graphql-markdown.dev/docs/guides/upgrade-1-47#deprecated-functions-of-graphql-markdowncore).
