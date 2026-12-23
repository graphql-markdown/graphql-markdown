---
"@graphql-markdown/core": patch
---

The import paths `config`, `diff`, `event-emitter`, `event-handlers`, `event-map`, `graphql-config`, `options/builder`, `printer`, `renderer` and `rendererHelpers` of `@graphql-markdown/core` moved. The old paths still work, so nothing breaks when you upgrade, but they are deprecated: move to [the new import paths](https://graphql-markdown.dev/docs/guides/upgrade-1-47#new-import-paths), or import from the package root when it exports the name you need.
