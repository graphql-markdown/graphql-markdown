---
"@graphql-markdown/graphql": patch
---

`loadSchema` no longer removes `rootTypes` from the options object you pass in, so the same options can be reused across calls.
