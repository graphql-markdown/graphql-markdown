---
"@graphql-markdown/formatters": patch
---

Zola: write the missing `_index.md` of the output folder. Without it, the folder address (for example `/graphql/`) did not exist, and Zola reported the homepage and the changelog page as orphan pages. Normal runs keep your own `_index.md`.

Generation is skipped when your schema has not changed, so run once with `--force` to get the file. `--force` deletes everything in the output folder. To keep your own section page, store it outside that folder, name it `_index.md`, and set `homepage` to its path (for example `./homepage/_index.md`, relative to the directory you run the generator from). Otherwise the default homepage is published at `/graphql/graphql/`.

The file is not written when `baseURL` is empty. It is also not written, and a warning is logged, when `content/graphql.md` or `content/graphql/index.md` exists.

If another page of your site uses the address `/graphql/` (`slug`, `path` or `aliases`), remove that setting. With `slug` or `path`, Zola fails to build. With `aliases`, it builds, but `/graphql/` shows either the redirect or the new section page, and this can change from one build to the next.
