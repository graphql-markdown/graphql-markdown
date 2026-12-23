---
"@graphql-markdown/core": patch
---

Fix the check of module paths when a script passes `null` as the command line `formatter` or `diff` value. The path then comes from the configuration, but one set in `.graphqlrc.yml` skipped the strict check for data files. It is now checked, and a path that is not allowed there, such as an absolute one, is rejected: use a package name or a `./` relative path, or set it in a JavaScript configuration file. The `gqlmd` command and scripts that do not pass `null` are not concerned.
