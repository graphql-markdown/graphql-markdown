---
"@graphql-markdown/core": patch
"@graphql-markdown/graphql": patch
---

GraphQL-Markdown now loads every schema source when `.graphqlrc` lists several (it used to load only the first):

```yaml
schema:
  - ./schema/*.graphql
  - ./extra.graphql
```
