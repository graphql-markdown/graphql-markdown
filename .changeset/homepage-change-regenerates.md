---
"@graphql-markdown/core": patch
---

Regenerate the documentation when only the custom `homepage` file changed. Watch mode (`--watch`) reported "nothing to regenerate", and so did a normal run with a `diffMethod` diff module. With a diff module and a custom homepage, the first run after upgrading regenerates once.
