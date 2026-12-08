---
"@graphql-markdown/formatters": patch
---

Declare `@graphql-markdown/core` 1.29 or later as an optional peer dependency: the presets' page rewriting (`transformRenderedPage`) needs it, so package managers now warn when formatters is upgraded without core.
