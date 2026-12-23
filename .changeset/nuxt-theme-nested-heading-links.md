---
"@graphql-markdown/nuxt-theme": patch
---

Fix the hydration warnings on API reference pages: fields and values are written as linked headings, and the theme wrapped a second link around them. Level 4 headings no longer get an automatic anchor link, including on your own Markdown pages. To change it, set `content.renderer.anchorLinks` in your `nuxt.config.ts`.
