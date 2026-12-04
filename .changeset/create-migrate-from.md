---
"create-graphql-markdown-docs": minor
---

Added `--from <tool>[:<config>]` to import the schema source, title and request headers from another docs generator (SpectaQL, DociQL, Magidoc, graphdoc, docusaurus-graphql-plugin or the original graphql-markdown CLI), in a new site or an existing project. For example: `npm create graphql-markdown-docs@latest -- --from spectaql --output docs/api`.
