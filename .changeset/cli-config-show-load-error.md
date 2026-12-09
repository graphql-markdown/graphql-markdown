---
"@graphql-markdown/cli": patch
---

`gqlmd config show --id <project>` now shows the real error when the GraphQL Config file is broken, instead of `Unknown project "<project>". Known: default.`

```bash
gqlmd config show --id admin   # reports the parse error of .graphqlrc.yml
```
