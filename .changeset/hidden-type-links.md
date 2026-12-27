---
"@graphql-markdown/printer-legacy": patch
---

Do not link to types and operations hidden with `skipDocDirective`, `onlyDocDirective` or `deprecated: "skip"`. They have no page, so their name is now shown as plain text instead of a dead link.
