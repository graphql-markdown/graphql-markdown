---
"@graphql-markdown/nuxt-theme": patch
---

The theme no longer imports from `vue`, a package it does not declare: it uses Nuxt's auto-imports, like the rest of its files. Nothing changes in your site.
