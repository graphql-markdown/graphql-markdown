---
"@graphql-markdown/core": minor
---

Support the pluggable diff module system. `diffMethod` accepts the new object form (`DiffMethodConfig`) to select and configure a diff module, and `afterCheckDiffHook` now receives the detected changes and can override the diff output.

Install and configure a diff module explicitly (for example `@graphql-markdown/diff` or `@graphql-markdown/diff-inspector`) via the `diffMethod` object form: a configured module that cannot be loaded now stops the generation with an error. The legacy string `diffMethod` values (`SCHEMA-DIFF`, `SCHEMA-HASH`) are deprecated and no longer load any diff module: no comparison is done, the documentation is always generated, and a deprecation warning is logged once per run. To keep comparing schemas, install `@graphql-markdown/diff` and use `diffMethod: { module: "@graphql-markdown/diff", method: "SCHEMA-DIFF" }`.

`BEFORE_CHECK` now receives the real `outputDir` instead of `tmpDir`. A diff hook decision (`event.output`) is ignored under `NONE` and `FORCE`, which always regenerate.

⚠️ Breaking change: `formatter` and `loaders` reject `file:` URLs and other URL schemes, and reject absolute paths coming from data config files (`.graphqlrc.yml`). The same rules apply to the new diff `module` setting. Data config files also reject `..` path traversal, backslashes and malformed package names: use a bare package name or a `./` relative path there. A data-file `diffMethod.module` that differs from the trusted config file's own `module` is validated strictly. From a JavaScript config file or CLI flag, a relative path starting with `./` or `../`, or an absolute path, is still accepted.
