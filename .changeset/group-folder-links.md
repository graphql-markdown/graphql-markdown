---
"@graphql-markdown/core": patch
"@graphql-markdown/printer-legacy": patch
"@graphql-markdown/types": patch
---

Fix broken links to pages in `groupByDirective` folders. With `categorySort` set, links to groups such as `IAM`, `User management` or `userStuff` missed the order prefix or had a wrong one. So did links into sites with a group named like another folder (`Types`, `objects`, `deprecated`). Group names mixing letters and digits, such as `A1 team`, could also be spelled differently in links. Links now match the written folders. Page paths do not change.
