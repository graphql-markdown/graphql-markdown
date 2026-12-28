---
"@graphql-markdown/nuxt-theme": patch
---

Recognise the schema changelog page by its `gqlmd_page: changelog` front matter marker, so it shows as its own page again instead of folded into the single-page reference, and is never confused with a schema entity named `Changelog`. Without the marker, a page named `schema_changelog` (any letter case) outside any kind folder (including `categorySort` and namespaced operation folders) still matches.
