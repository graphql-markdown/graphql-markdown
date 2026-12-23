---
"@graphql-markdown/changelog": patch
---

Fixed a race where two processes taking over the same abandoned snapshot lock could both run the changelog update.
