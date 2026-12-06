---
"@graphql-markdown/nuxt-theme": patch
---

Editing `generate-docs.ts` while `nuxt dev` is running now takes effect. Nuxt restarted as expected, but the old version of the file was reused, so changes such as a new `groupByDirective` option were ignored until you stopped and restarted dev.
