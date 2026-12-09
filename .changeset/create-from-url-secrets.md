---
"create-graphql-markdown-docs": patch
---

`--from` no longer copies credentials or query parameters of the imported schema URL into `.graphqlrc` or the terminal: they are replaced by environment variable references, and the scaffolder lists the variables to set.
