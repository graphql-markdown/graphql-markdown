---
"@graphql-markdown/core": patch
"@graphql-markdown/cli": patch
---

Fix watch mode (`--watch`) missing a save made while the first generation was running, for a schema file, a code-first schema module, a YAML or JSON configuration file, or a local formatter, loader or diff module: the pages stayed out of date until the next save.
