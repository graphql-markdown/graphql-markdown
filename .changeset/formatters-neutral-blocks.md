---
"@graphql-markdown/formatters": patch
---

Move the block formatters shared by the Hugo, Docsify and Zola presets to a neutral module, so no preset depends on another. Output and exports are unchanged.
