---
"@graphql-markdown/cli": minor
---

`gqlmd telemetry` now has `enable`, `disable` and `status` subcommands. `gqlmd telemetry --help` lists them, and a typo gets a suggestion. Existing invocations keep working.

```bash
gqlmd telemetry status
gqlmd telemetry statsu   # error: unknown command 'statsu' (Did you mean status?)
```
