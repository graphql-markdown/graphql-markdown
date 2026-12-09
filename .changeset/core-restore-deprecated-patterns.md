---
"@graphql-markdown/core": patch
---

Keep `WORD_BOUNDARY`, `CASE_TRANSITION`, `LETTER_DIGIT_TRANSITION`, `DIGIT_LETTER_TRANSITION` and `NUMERIC_PREFIX` in `PATTERNS` as deprecated entries instead of removing them. GraphQL-Markdown no longer uses them, and they will be removed in a future version: copy the value if you need it.
