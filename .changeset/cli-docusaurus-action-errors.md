---
"@graphql-markdown/cli": patch
---

Under Docusaurus, an invalid flag combination now prints one error line and exits with code 1, instead of an unhandled rejection with a full stack trace.

```bash
npx docusaurus graphql-to-doc --watch-clean   # --watch-clean requires --watch.
```
