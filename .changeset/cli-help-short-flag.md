---
"@graphql-markdown/cli": patch
"@graphql-markdown/docusaurus": patch
---

Fix: `-h` now shows the command help on `graphql-to-doc` and `gqlmd config show`, instead of being the shorthand of `--homepage`.

`-h <file>` for `--homepage` is deprecated. It still sets the homepage but logs a warning, and will only show help in a future version. Use `--homepage <file>`.

```diff
- gqlmd graphql-to-doc -h ./docs/home.md
+ gqlmd graphql-to-doc --homepage ./docs/home.md
```
