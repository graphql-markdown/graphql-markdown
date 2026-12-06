---
"@graphql-markdown/formatters": minor
"@graphql-markdown/core": patch
"@graphql-markdown/types": patch
---

Formatters can export `transformRenderedPage` to rewrite a page in memory before it is written. The `mdx`, `mkdocs`, `mdbook` and `yard` presets now use it for their link rewriting and YARD conversion instead of reading every page back and writing it a second time, which halves the writes for these presets.

⚠️ Breaking change: these four presets no longer export `afterRenderTypeEntitiesHook`; a custom formatter that re-exported it should export `transformRenderedPage` instead.
