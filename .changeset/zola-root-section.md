---
"@graphql-markdown/formatters": patch
---

Zola: write the missing `_index.md` of the output folder. Without it, the folder address (for example `/graphql/`) did not exist, and Zola reported the homepage and the changelog page as orphan pages. Your own `_index.md` is not overwritten. If your schema has not changed, run once with `--force` to get the file. `--force` empties the output folder: if you wrote `_index.md` there by hand, you already have the file and do not need that run.
