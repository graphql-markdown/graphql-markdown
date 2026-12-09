---
"@graphql-markdown/core": patch
---

Watch mode no longer claims to honour `Retry-After`: the remote loader does not expose response headers, so polling only backs off exponentially (up to 5 minutes, or the interval if longer). The unused `retryAfterSec` handling is removed.
