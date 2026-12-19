---
"@graphql-markdown/nuxt-theme": minor
---

Pass the formatter as a path instead of a `file:` URL, as `file:` URLs are now rejected by core.

⚠️ Breaking change: `file:` URLs and other URL schemes (`data:`, `http:`, `https:`, `node:`, …) are rejected, and absolute paths are rejected when they come from a data config file (`.graphqlrc.yml`). Use a bare package name, a relative path starting with `./` or `../`, or (from a JavaScript config file) an absolute path, for example `fileURLToPath(new URL("./lib/x.mjs", import.meta.url))`.
