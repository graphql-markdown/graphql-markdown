---
"@graphql-markdown/utils": minor
---

Validate module specifiers in the shared module helpers so configured modules cannot be loaded from URL schemes or untrusted absolute paths.

⚠️ Breaking change: `file:` URLs and other URL schemes (`data:`, `http:`, `https:`, `node:`, …) are rejected, and absolute paths are rejected when they come from a data config file (`.graphqlrc.yml`). Use a bare package name, a relative path starting with `./` or `../`, or (from a JavaScript config file) an absolute path, for example `fileURLToPath(new URL("./lib/x.mjs", import.meta.url))`.
