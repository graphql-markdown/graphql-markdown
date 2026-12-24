---
"@graphql-markdown/core": minor
---

Export `loadChangelogDiffModule`, which loads the module set in `changelog.diff`. The documentation generation and `gqlmd changelog update` both use it. A relative module path is resolved from the optional `cwd` argument, by default `process.cwd()`.
