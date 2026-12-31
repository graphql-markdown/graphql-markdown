---
"@graphql-markdown/core": patch
---

Fix slow page generation (quadratic time) when a page file name contains a very long run of hyphens. The generated output is unchanged.
