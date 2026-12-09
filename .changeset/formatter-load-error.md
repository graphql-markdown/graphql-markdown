---
"@graphql-markdown/core": patch
---

Deprecate the silent fallback to the default formatter: when the configured `formatter` module cannot be loaded, a warning is logged and the default formatter is still used. In a future version, a formatter that cannot be loaded will stop generation.
