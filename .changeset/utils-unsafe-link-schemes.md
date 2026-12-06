---
"@graphql-markdown/utils": patch
---

Links in schema text only become links when they point to an `http`/`https` URL or a relative path. Any other scheme (`javascript:`, `data:`, `mailto:`, …) is now rendered as plain text, so a schema description cannot inject a script link into the generated pages.
