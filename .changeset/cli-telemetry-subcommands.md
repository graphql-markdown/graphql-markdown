---
"@graphql-markdown/cli": minor
---

`gqlmd telemetry` now has `enable`, `disable` and `status` subcommands. `gqlmd telemetry --help` lists them, and a typo gets a suggestion. `enable`, `disable` and `status` work as before. An unknown action now fails with commander's `error: unknown command '<action>'` (exit 1) and a suggestion, instead of the former `Unknown action "<action>"` message.

```bash
gqlmd telemetry status
gqlmd telemetry statsu   # error: unknown command 'statsu' (Did you mean status?)
```
