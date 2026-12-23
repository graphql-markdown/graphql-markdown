---
"@graphql-markdown/core": patch
---

Fix formatter hooks leaking between runs. When the generator runs several times in one process (scripts calling `generateDocFromSchema` or `runGraphQLMarkdown`), a run without a `formatter` no longer runs the hooks of the previous run's formatter. These hooks could write navigation and section index files (for example DocFX's `toc.yml` or Hugo's `_index.md`), and could change the pages: the YARD formatter forces the flat hierarchy, and hooks of a custom formatter ran too. A formatter's hooks are now removed when its run ends. Runs that overlap in the same process still share them, so run them one after the other.

Files already written by mistake are not removed. Run the affected generation once with `force: true` (the `--force` option), which empties its output folder. Files written outside that folder (mdBook's `SUMMARY.md`, Docsify's `_sidebar.md`) have to be restored or deleted by hand.

The `gqlmd` CLI (one project per process) and the Docusaurus plugin (which sets a formatter unless you set it to `null`) are not concerned. This change does not affect hooks you register yourself.
