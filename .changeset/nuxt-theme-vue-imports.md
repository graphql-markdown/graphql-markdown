---
"@graphql-markdown/nuxt-theme": patch
---

The theme no longer imports from `vue`, a package it does not declare, so it cannot fail to resolve it under a strict dependency layout such as pnpm's.
