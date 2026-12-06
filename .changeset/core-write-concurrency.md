---
"@graphql-markdown/core": patch
---

Write at most 32 pages to the output destination at a time, instead of every page of the schema at once, so large schemas no longer open thousands of files or send thousands of concurrent requests to a custom output adapter. Set `GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES` to change the limit.
