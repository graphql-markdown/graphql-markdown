---
"@graphql-markdown/utils": minor
"@graphql-markdown/diff": minor
"@graphql-markdown/changelog": patch
---

`@graphql-markdown/utils` now exports `compareCodeUnits` (sorts strings by UTF-16 code unit, same order on every machine) and `isUpwardRelative` (tells whether a relative path leaves its base folder). `@graphql-markdown/diff` now exports `isSchemaChange` and `pickSchemaChange`, which check and clean a `SchemaChange` read from stored data.
