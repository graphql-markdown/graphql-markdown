---
"@graphql-markdown/utils": patch
---

Code fences in schema text are now kept as code only when all supported renderers (including Python-Markdown, used by MkDocs and Pelican) agree that they are code. Otherwise, their content is escaped like regular text.

For example, a fence opened with 3 backticks and closed with 4 is now escaped:

`````text
```
<b>raw HTML</b>
````
`````
