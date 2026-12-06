---
"@graphql-markdown/formatters": minor
"@graphql-markdown/core": patch
"@graphql-markdown/types": patch
---

Formatters can export `transformRenderedPage` to rewrite a page in memory before it is written. The `mdx`, `mkdocs`, `mdbook`, `yard` and `docfx` presets now use it for their link rewriting, `uid` rewriting and YARD conversion instead of reading every page back and writing it a second time, which halves the writes for these presets.

⚠️ Breaking change: `mdx`, `mkdocs`, `mdbook` and `yard` no longer export `afterRenderTypeEntitiesHook`, and the `docfx` one no longer rewrites the page (it only maintains `toc.yml`); a custom formatter that re-exported them should export `transformRenderedPage` instead.
