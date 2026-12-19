---
"@graphql-markdown/core": minor
---

Support the pluggable diff module system. `diffMethod` accepts the new object form (`DiffMethodConfig`) to select and configure a diff module, and `afterCheckDiffHook` now receives the detected changes and can override the diff output.

⚠️ Breaking change: `@graphql-markdown/diff` is no longer implicitly loaded. Install and configure a diff module explicitly (for example `@graphql-markdown/diff` or `@graphql-markdown/diff-inspector`) via the `diffMethod` object form. The legacy string `diffMethod` values are deprecated and log a migration warning.
