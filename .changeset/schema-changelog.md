---
"@graphql-markdown/changelog": minor
---

New package: a schema changelog for GraphQL-Markdown. It builds a "what changed in the API" history from **git** (SDL schema files committed to the repository) or from **snapshots** (one JSON file per entry, for remote schemas), and renders it as a "Schema changes" MDX page through the active formatter: entries newest first, changes grouped by criticality (breaking / dangerous / safe), all messages and labels MDX-escaped like descriptions. Revisions are compared through the configured diff module's `compareSchemas`, falling back to the plain `@graphql-markdown/diff` comparison. The git source detects shallow clones (warns with the `fetch-depth: 0` fix), caches the committed history in `tmpDir` and shows uncommitted changes as an "Unreleased" entry. It also validates its own `changelog` option (`parseChangelogConfig`). See the new [Publish a schema changelog](https://graphql-markdown.dev/docs/guides/schema-changelog) guide.
