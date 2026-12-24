---
"@graphql-markdown/changelog": minor
"@graphql-markdown/core": minor
---

Link the entities named in the schema changelog to their documentation page. Types, directives, queries, mutations and subscriptions link to their own page; other fields, arguments and enum values link to the page of the type or directive they belong to. Built-in directives are linked when they have a page. Built-in scalars, introspection types, root operation types and anything removed from the schema are never linked. Links are built with the printer's own link generation, so they match the page URL whatever the hierarchy, grouping, base URL or link root. Link targets are percent-encoded, and unsafe targets are refused: any scheme other than http, https or mailto, and any control character. The printer is also initialized when type pages are skipped, so the links do not depend on whether the schema changed.
