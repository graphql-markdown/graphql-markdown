---
"@graphql-markdown/nuxt-theme": patch
---

Fix the hydration warnings on API reference pages: fields and values are written as linked headings, and the theme wrapped a second link around them.

Level 4 headings (`####`) no longer get an automatic link, including on your own Markdown pages. They keep their id, so addresses ending in `#heading` still work.

To get the links back, set `content.renderer.anchorLinks` to `{ h4: true }` in your `nuxt.config.ts`. This also brings back the links inside links and the hydration warnings on reference pages.
