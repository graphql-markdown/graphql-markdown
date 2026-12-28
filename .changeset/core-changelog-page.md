---
"@graphql-markdown/core": minor
---

Support the opt-in `changelog` setting. `buildConfig` has the `@graphql-markdown/changelog` package validate it (unknown keys throw with a suggestion for a likely typo, `source` and `labels` are enum-checked, `since` and `file` must be non-empty strings) and validates `diff` itself like the `diffMethod` object form (string form rejected). When the package is not installed the option is not validated. When set, generation writes a "Schema changes" page (`SCHEMA_CHANGELOG.md` or `.mdx`) at the output root after the homepage, through the configured `outputAdapter`, using the optional `@graphql-markdown/changelog` package loaded on demand; a missing package or a changelog failure is logged as a warning and never fails the documentation generation. The changelog is independent of `diffMethod` and works with `NONE`, `FORCE` and `--force`.
