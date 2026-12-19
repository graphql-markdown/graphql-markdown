---
"@graphql-markdown/logger": minor
---

The logger module name is rejected when it uses a URL scheme (`data:`, `http:`, `https:`, `file:`, `node:`, …), so it cannot make `import()` execute inline code or fetch a remote module. Absolute and relative paths stay allowed.

⚠️ Breaking change: a logger module given as a `file:` URL is now rejected. Use a bare package name or a path instead.
