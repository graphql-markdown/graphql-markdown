---
"@graphql-markdown/graphql": minor
---

Schema `loaders` entries are validated before they are imported.

⚠️ Breaking change: `file:` URLs and other URL schemes (`data:`, `http:`, `https:`, `node:`, …) are rejected, and absolute paths are rejected when they come from a data config file (`.graphqlrc.yml`). Use a bare package name, a relative path starting with `./` or `../`, or (from a JavaScript config file) an absolute path, for example `fileURLToPath(new URL("./lib/x.mjs", import.meta.url))`.
