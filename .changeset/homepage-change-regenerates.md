---
"@graphql-markdown/core": patch
---

Regenerate the documentation when only the custom `homepage` file changed. Since 1.46.0, watch mode (`--watch`) ignored such a change, and so did a normal run whose `diffMethod` compares schemas. If you use a custom homepage and the object form of `diffMethod`, the first run after upgrading regenerates once.
