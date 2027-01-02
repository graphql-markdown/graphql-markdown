---
"@graphql-markdown/utils": minor
"@graphql-markdown/core": patch
"@graphql-markdown/graphql": patch
"@graphql-markdown/cli": patch
---

Credentials in the `schema` URL no longer appear in the output of `gqlmd`. Previous versions print the whole URL, in the messages of a successful generation and in load errors, also for `changelog update`. The user name, password, query values and fragment are now replaced by `***`. A query token without a name (`?abc123`) is masked too, also in watch mode and `config show`.

If such a URL was used where others can read the logs, such as a public CI, revoke the token and create a new one. A token in the URL path (`/v1/<token>/graphql`) cannot be recognised and is still printed.
