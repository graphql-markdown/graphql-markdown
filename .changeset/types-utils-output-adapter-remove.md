---
"@graphql-markdown/types": minor
"@graphql-markdown/utils": minor
---

Output adapters can now provide an optional `removeFile(filePath)` to delete a page they wrote earlier. The built-in file system adapter implements it, and existing custom adapters keep working without it.
