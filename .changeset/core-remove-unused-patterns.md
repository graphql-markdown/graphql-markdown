---
"@graphql-markdown/core": minor
---

Remove the unused `WORD_BOUNDARY`, `CASE_TRANSITION`, `LETTER_DIGIT_TRANSITION`, `DIGIT_LETTER_TRANSITION` and `NUMERIC_PREFIX` regexes from `PATTERNS` (`@graphql-markdown/core/const/patterns`, exported on JSR only). Nothing in the packages used them.

⚠️ Breaking change: code importing one of these keys must define its own regex, for example `const NUMERIC_PREFIX = /^\d{2}-/;`.
