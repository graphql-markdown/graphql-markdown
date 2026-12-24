---
"@graphql-markdown/core": patch
---

Fix the check of module paths when a script passes `null` as the command line `formatter` or `diff` value. The path then comes from the configuration, but one set in a GraphQL Config file, such as `.graphqlrc.yml`, skipped the strict check for these files. It is now checked, and a path that is not allowed there, such as an absolute one, is rejected: use a package name or a `./` relative path, or pass it in the options of the script. The `gqlmd` command and scripts that do not pass `null` are not concerned.
