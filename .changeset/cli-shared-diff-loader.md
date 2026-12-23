---
"@graphql-markdown/core": minor
"@graphql-markdown/cli": patch
---

`gqlmd changelog update` now loads the `changelog.diff` module with the same loader as the documentation generation (`loadChangelogDiffModule`, now exported by `@graphql-markdown/core`), and loads its optional packages with the `jsr:`/`npm:` prefixes on Deno.
