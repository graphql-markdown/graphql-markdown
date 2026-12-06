---
"@graphql-markdown/cli": minor
---

Add watch mode (development only): `gqlmd graphql-to-doc --watch` regenerates the documentation when the schema changes. Local schema files are watched, remote ones are polled (`--watch-interval <seconds>`, default 60, minimum 20; `github:` pointers at most once a minute), and `--watch-clean` empties the output folder on the first run. Failed runs keep the last good pages, pages of removed types are deleted, and inputs that cannot reload in-process (JS config, formatter or loader modules) restart the command automatically. `--watch-interval` and `--watch-clean` require `--watch`, and `--watch` cannot be combined with `--config`.

`watchGraphQLMarkdown(options, cliOptions, loggerModule, context, { signal, onAfterRun, onRestartRequired })` is exported for programmatic use. See the new [Watch mode guide](https://graphql-markdown.dev/docs/guides/watch-mode).
