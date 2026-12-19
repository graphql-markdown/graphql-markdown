---
"@graphql-markdown/core": minor
---

Support the pluggable diff module system. `diffMethod` accepts the new object form (`DiffMethodConfig`) to select and configure a diff module, and `afterCheckDiffHook` now receives the detected changes and can override the diff output.

Install and configure a diff module explicitly (for example `@graphql-markdown/diff` or `@graphql-markdown/diff-inspector`) via the `diffMethod` object form: a configured module that cannot be loaded now stops the generation with an error. The legacy string `diffMethod` values (`SCHEMA-DIFF`, `SCHEMA-HASH`) are deprecated: they still implicitly load the optional `@graphql-markdown/diff` peer dependency, log a migration warning, and fall back to regenerating when that package is not installed.
