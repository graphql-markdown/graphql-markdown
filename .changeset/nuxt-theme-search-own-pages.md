---
"@graphql-markdown/nuxt-theme": patch
---

Fix the search for pages of your own placed directly next to the generated folders, for example `content/api-reference/guide.md`, on sites with one page per type: they were missing from the results and are now found, in a group named after the page.
