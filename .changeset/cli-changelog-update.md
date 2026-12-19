---
"@graphql-markdown/cli": minor
---

Add the `gqlmd changelog update` command. For a `source: "snapshot"` changelog, it diffs the current schema against the newest snapshot entry (the baseline) and writes one JSON file holding the changes and the full SDL of this schema version to the `changelog.file` directory, ready to be committed. It is meant to run locally or as a pull-request step, never during a docs build, so CI builds stay read-only and reproducible. See [Publish a schema changelog](https://graphql-markdown.dev/docs/guides/schema-changelog).
