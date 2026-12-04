---
"create-graphql-markdown-docs": minor
---

Added `--from <tool>[:<config>]` to import the schema source, title and request headers from another docs generator (SpectaQL; Redocly, from `redocly.yaml` read as YAML; the graphql-docs Ruby gem, read as text only, also in projects without a package.json; or Magidoc via an explicit `--from magidoc` since its config is code), in a new site or an existing project. Headers are written as environment variable references in both modes. For example: `npm create graphql-markdown-docs@latest -- --from spectaql --output docs/api`.
