---
"@graphql-markdown/core": patch
"@graphql-markdown/graphql": patch
"@graphql-markdown/printer-legacy": patch
"@graphql-markdown/types": patch
---

Fix the links when the folders of the `api` hierarchy are renamed, for example `hierarchy: { api: { operations: "queries", types: "my-types" } }`. Links now point to the renamed folders. Sites without custom folder names do not change.

With `categorySort`, both renamed folders had the order number `01-`. They are now numbered like the default folders, so some folders get a new name. With `categorySort: "natural"` and no groups, the `operations` folder keeps `01-` and only the `types` folder moves, for example from `01-my-types/06-objects/project` to `02-my-types/06-objects/project`. With groups or your own `categorySort` function, other numbers can change. If these numbers are part of your page addresses, update your bookmarks or add redirects. Docusaurus leaves them out by default.
