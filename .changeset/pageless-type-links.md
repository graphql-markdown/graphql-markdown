---
"@graphql-markdown/graphql": patch
"@graphql-markdown/printer-legacy": patch
---

Fix broken links to types that have no page. A field whose type only groups operations (such as `AdminQuery`), or is a root type (`Query`, `Mutation`, `Subscription`, whatever its name), now shows the type name as plain text instead of linking to a page that does not exist.
