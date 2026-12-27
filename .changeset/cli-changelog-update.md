---
"@graphql-markdown/cli": minor
---

Add the `gqlmd changelog update` command. For a `source: "snapshot"` changelog, it diffs the current schema against the last snapshot entry (the baseline; after a merge of branches, all the last ones, recording only what none has) and writes one JSON file holding the changes and the full SDL of this schema version to the `changelog.file` directory, ready to be committed. When `changelog.file` is not set, the snapshot directory is per instance (`.graphql-markdown/changelog`, or `.graphql-markdown/changelog-<id>` for a named instance). It is meant to run locally or as a pull-request step, never during a docs build, so CI builds stay read-only and reproducible. See [Publish a schema changelog](https://graphql-markdown.dev/docs/guides/schema-changelog).
