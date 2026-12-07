---
"@graphql-markdown/nuxt-theme": minor
---

`nuxt dev` now regenerates the docs in-process when the schema changes, without restarting Nuxt. Set `gqlmdGenerate: { watch: false }` to turn it off, and use `combineGenerateDocs` to watch several schemas.
