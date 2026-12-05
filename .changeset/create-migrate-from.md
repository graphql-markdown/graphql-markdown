---
"create-graphql-markdown-docs": minor
---

Added `--from <tool>[:<config>]` to import the schema source, title and request headers from another docs generator (SpectaQL, or Magidoc via an explicit `--from magidoc` since its config is code), in a new site or an existing project. Headers are written as environment variable references in both modes. For example: `npm create graphql-markdown-docs@latest -- --from spectaql --output docs/api`.
