---
"@graphql-markdown/core": patch
---

If you generate documentation several times in one process, a run without a formatter no longer runs the hooks of the formatter used by the previous run (for example DocFX writing its `toc.yml`). Hooks you register yourself are not affected by this change.
