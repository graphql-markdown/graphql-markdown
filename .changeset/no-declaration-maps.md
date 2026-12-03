---
"@graphql-markdown/cli": patch
"@graphql-markdown/core": patch
"@graphql-markdown/diff": patch
"@graphql-markdown/docusaurus": patch
"@graphql-markdown/formatters": patch
"@graphql-markdown/graphql": patch
"@graphql-markdown/helpers": patch
"@graphql-markdown/logger": patch
"@graphql-markdown/printer-legacy": patch
"@graphql-markdown/telemetry": patch
"@graphql-markdown/types": patch
"@graphql-markdown/utils": patch
---

The published packages no longer include the `.d.ts.map` declaration maps. They pointed to TypeScript sources that are not published, so editors could not use them, and they made each package about 10% larger.
