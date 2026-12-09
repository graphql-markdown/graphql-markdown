---
"@graphql-markdown/cli": minor
"@graphql-markdown/core": minor
"@graphql-markdown/types": patch
"@graphql-markdown/telemetry": patch
---

Add a command to print the resolved configuration of a GraphQL Config project. `gqlmd config show [--id <id>] [--format inspect|json|yaml|mjs]` prints the configuration after defaults and overrides are applied. It accepts the same override flags as `graphql-to-doc`.

```shell
gqlmd config show --format json
```

`graphql-to-doc` gets a `--print-config` flag and a `--format` option. In Docusaurus, run it as `npx docusaurus graphql-to-doc --print-config --format json`. In `json`, `yaml` and `mjs` output, functions appear as `"[Function name]"`. Secrets are masked in every format: URL credentials and query values, header values, and keys such as `token`, `authorization`, `apiKey` or `password` print as `***`.

`--config` is deprecated. It still works but logs a warning. Use `--print-config` (Docusaurus) or `gqlmd config show` instead.

```diff
- gqlmd graphql-to-doc --config
+ gqlmd config show
```

```diff
- npx docusaurus graphql-to-doc --config
+ npx docusaurus graphql-to-doc --print-config --format json
```

Printing the configuration no longer sends telemetry.

Fix: an unknown option under `docusaurus graphql-to-doc` now reports `unknown option` instead of crashing with a `TypeError`.

See the [settings reference](https://graphql-markdown.dev/docs/reference/settings#--print-config).
