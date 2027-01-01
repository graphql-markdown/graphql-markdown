---
"@graphql-markdown/utils": minor
"@graphql-markdown/diff": minor
"@graphql-markdown/changelog": patch
---

`@graphql-markdown/utils` now exports `compareCodeUnits` (compares strings by UTF-16 code unit, for the same sort order on every machine) and `isUpwardRelative` (tells whether a relative path leaves its base folder). `@graphql-markdown/diff` now exports `isSchemaChange`, which checks the shape of a `SchemaChange` read from stored data, and `pickSchemaChange`, which drops its unknown properties. They are mainly for GraphQL-Markdown's own packages: there is nothing to do when upgrading.
