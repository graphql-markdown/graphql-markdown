---
"@graphql-markdown/utils": patch
---

Links in schema descriptions whose path has a query string with `&`, such as `[search](/search?q=1&page=2)`, stay links again. Character references and backslash escapes are decoded before the scheme is checked, so obfuscated links such as `javascript&#58;…` are still rendered as plain text.
