---
"@graphql-markdown/core": patch
"@graphql-markdown/graphql": patch
"@graphql-markdown/printer-legacy": patch
"@graphql-markdown/types": patch
---

Fix the links when the folders of the `api` hierarchy are renamed, for example `hierarchy: { api: { operations: "queries-and-mutations" } }`. Links pointed to the default `operations` and `types` folders, so they were broken. With `categorySort`, both renamed folders also got the order number `01-`. They now get the same numbers as the default folders, so their paths change once after upgrading.
