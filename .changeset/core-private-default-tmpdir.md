---
"@graphql-markdown/core": patch
"@graphql-markdown/types": patch
---

Give each project its own private default `tmpDir`, in the user cache folder instead of the shared OS temp folder.

Default location changed: the schema reference now lives in `<user cache folder>/graphql-markdown/diff/<id>`, where `<id>` is derived from the output folder. The first run after upgrading regenerates once. CI jobs that cached `/tmp/@graphql-markdown/docusaurus` should cache the new path or set `tmpDir`.
