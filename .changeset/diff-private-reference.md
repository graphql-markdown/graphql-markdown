---
"@graphql-markdown/diff": patch
"@graphql-markdown/types": patch
---

Write the schema reference atomically, and check the default reference folder (real directory, owned by the user, not writable by others) before using it. When the check fails the schema is treated as changed. A folder set with `tmpDir` is never checked.
