---
"@graphql-markdown/formatters": patch
"@graphql-markdown/core": patch
---

The `afterRenderTypeEntitiesHook` export of the `mdx`, `mkdocs`, `mdbook` and `yard` presets works again, as a deprecated alias of `transformRenderedPage` that logs a warning once. Custom formatters re-exporting it keep working; core skips the alias when the module also exports the matching `transformRenderedPage`, so pages are not transformed twice.
