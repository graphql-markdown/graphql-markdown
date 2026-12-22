---
"@graphql-markdown/core": patch
---

Fix `docOptions.frontMatter: false` being turned into an empty object, so the front matter is now disabled on all generated pages, including the changelog page.
