---
"@graphql-markdown/cli": patch
---

`gqlmd --help` now works in a folder without a GraphQL Config file, and `gqlmd --version` prints the version. Before, any `gqlmd` command crashed there with an unhandled `ConfigNotFoundError`.
