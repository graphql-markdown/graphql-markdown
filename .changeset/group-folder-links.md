---
"@graphql-markdown/core": patch
"@graphql-markdown/printer-legacy": patch
"@graphql-markdown/types": patch
---

Fix broken links to pages in `groupByDirective` folders. You can be affected if you set `categorySort` and have groups such as `IAM`, `User management` or `userStuff`, or a group named like a built-in folder (`Types`, `objects`, `deprecated`). Group names mixing letters and digits, such as `A1 team`, are affected even without `categorySort`. Links are now fixed and pages stay where they are. Generate your docs again to update the links.
