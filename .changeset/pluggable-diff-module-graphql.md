---
"@graphql-markdown/graphql": minor
---

Schema `loaders` entries are validated before they are imported.

⚠️ Breaking change: `file:` URLs and other URL schemes (`data:`, `http:`, `https:`, `node:`, …) are rejected, and absolute paths are rejected when they come from a data config file (`.graphqlrc.yml`). In a data config file (`.graphqlrc.yml`) use a bare package name or a `./` relative path (absolute paths, `..` traversal, backslashes and URL schemes are rejected there); from a JavaScript config file or the CLI, `../` relative paths and absolute paths are also accepted, for example `fileURLToPath(new URL("./lib/x.mjs", import.meta.url))`.
