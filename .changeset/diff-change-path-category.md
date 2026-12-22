---
"@graphql-markdown/types": minor
"@graphql-markdown/diff": minor
"@graphql-markdown/diff-inspector": minor
---

Add a structured `changePath` (type, member, argument, directive or schema) and a normalized `category` (added, removed, changed, description or deprecation) to `SchemaChange`, and the `ChangeBadge` and `ChangeBadgeIndex` types. `@graphql-markdown/diff` and `@graphql-markdown/diff-inspector` now fill them for every GraphQL Inspector change type from the change metadata. Changes of an unknown type are left without them. Custom diff modules can fill the same fields.
