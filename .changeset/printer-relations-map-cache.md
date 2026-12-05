---
"@graphql-markdown/printer-legacy": patch
---

Compute the schema map used for the "Returned By", "Member Of" and "Implemented By" sections once per schema instead of three times per page, which made generation much slower on large schemas.
