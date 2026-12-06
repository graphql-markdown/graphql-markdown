---
"@graphql-markdown/helpers": patch
---

`interpolate` and `directiveDescriptor` resolve only a value's own properties: a template such as `${constructor}` now prints the fallback instead of a built-in function.
