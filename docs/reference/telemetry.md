---
sidebar_position: 50
description: What anonymous usage data GraphQL-Markdown collects, how custom values are masked, and how to opt out.
keywords:
  - GraphQL-Markdown telemetry
  - anonymous usage data
  - opt out
  - DO_NOT_TRACK
  - GDPR
---

# Telemetry

GraphQL-Markdown collects **anonymous** usage data to learn which loaders, formatters and settings are used, so the project can focus on what matters. It is opt-out and easy to disable. The aggregated results are public: see the [public statistics](#public-statistics).

One event describes **which configuration is used to generate**, and a second one **how the generation went**: the number of pages, the duration and, on failure, the error type. There are no error messages and no data from your schema.

## What is collected

One event is sent for each distinct configuration, at most once per process. The same configuration run again on the same machine is not sent twice.

```json
{
  "v": 1,
  "event": "config",
  "pkg": "@graphql-markdown/core",
  "pkgVersion": "0.1",
  "nodeMajor": 24,
  "graphqlMajor": 16,
  "os": "darwin",
  "ci": false,
  "pm": "unknown",
  "firstRun": false,
  "trigger": "cli",
  "container": false,
  "wsl": false,
  "config": {
    "schema": "<url>",
    "rootPath": "<path>",
    "baseURL": "<url>",
    "linkRoot": "<path>",
    "homepage": "<path>",
    "formatter": "@graphql-markdown/docusaurus",
    "skipDocDirective": ["<string>"],
    "groupByDirective": {
      "directive": "<string>",
      "field": "<string>",
      "fallback": "<string>"
    },
    "printTypeOptions": {
      "deprecated": "group",
      "typeBadges": true
    },
    "metatags": "<object>",
    "loaders": {
      "UrlLoader": "@graphql-tools/url-loader"
    }
  },
  "loader": "url",
  "cli": {
    "force": true
  }
}
```

| Field                       | Meaning                                                                                                                                                                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v`                         | Payload schema version.                                                                                                                                                                                                                                                      |
| `event`                     | `config`, `generate`, `create_scaffold` or `create_wire`.                                                                                                                                                                                                                    |
| `pkg`, `pkgVersion`         | Package that reported the event and its version, sent as major.minor only (no patch or prerelease).                                                                                                                                                                          |
| `nodeMajor`, `graphqlMajor` | Major versions only.                                                                                                                                                                                                                                                         |
| `os`, `pm`                  | Platform (`darwin`, `linux`, `win32`) and package manager (`npm`, `pnpm`, `yarn`, `bun`).                                                                                                                                                                                    |
| `ci`, `ciProvider`          | Whether a CI environment was detected, and which one (see [CI behaviour](#ci-behaviour)).                                                                                                                                                                                    |
| `firstRun`                  | `true` only when no telemetry preference file existed before the run. Never `true` in CI.                                                                                                                                                                                    |
| `trigger`                   | Entry point: `cli`, `create`, `docusaurus`, `nuxt` or `programmatic`.                                                                                                                                                                                                        |
| `container`, `wsl`          | Running in a container or in WSL.                                                                                                                                                                                                                                            |
| `loader`                    | Kind of schema pointer: `url`, `git`, `github`, `file-sdl`, `file-json`, `code-file` (`.ts`, `.tsx`, `.js`, `.vue`, `.svelte`, `.astro`…), `glob`, `inline-sdl` or `unknown`. Several pointers of one kind give that single kind; mixed kinds give a list of distinct kinds. |
| `config`, `cli`             | The settings used, from the config sources and from CLI flags, with custom values masked.                                                                                                                                                                                    |
| `target`, `mode`            | `create_scaffold` and `create_wire` events only: the framework preset and the scaffolder mode.                                                                                                                                                                               |
| `from`                      | `create_scaffold` and `create_wire` events only: the tool imported, with `--from` or after you accept a detected one (`spectaql` or `magidoc`). Not sent when nothing is imported.                                                                                           |

### Watch mode

With [`--watch`](/docs/reference/settings#--watch), one `config` event and one `generate` event are sent for the first run only. Later runs, remote polls and restarts of the watch process (after a configuration change or a crash) send nothing, and neither do restarts of `nuxt dev` with the Nuxt theme. The `cli` field then carries `watch`, `watchInterval` and `watchClean`, as plain booleans and number.

### Generate event

When generation ends, one `generate` event is sent per run, with the same header fields (no `config`, `cli` or `loader`):

```json
{
  "v": 1,
  "event": "generate",
  "pkg": "@graphql-markdown/core",
  "pkgVersion": "1.40",
  "trigger": "cli",
  "pages": 182,
  "durationMs": 2300
}
```

| Field        | Meaning                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pages`      | Number of pages generated (`0` when the run failed before rendering).                                                                                                                                                                                                                                                                                                                     |
| `durationMs` | Generation time, rounded to 100 ms.                                                                                                                                                                                                                                                                                                                                                       |
| `errorType`  | Only when the run failed: a built-in error class (`Error`, `TypeError`, `RangeError`, `SyntaxError`, `ReferenceError`, `GraphQLError`, `AggregateError`, `AbortError`, `SystemError`), optionally with its system code (`Error:ENOENT`); `<custom-error>` for any other class; `<no-schema>` when the schema could not be loaded; prefixed with `post:` when only post-processing failed. |

## Masking

Settings are sent with their values, but every custom string, URL and path is replaced by a mask token. The rules are allowlist-first: anything not covered is masked.

| Value kind                                                                                                                                                                                                                                                                          | Sent as                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| boolean, number, `null`                                                                                                                                                                                                                                                             | as-is                                                                                                                               |
| string in a known enum (`diffMethod`, `printTypeOptions.deprecated`, `hierarchy`, `docOptions.*` enums, `formatter` presets and `@graphql-markdown/*` packages, `homepage: false`)                                                                                                  | as-is                                                                                                                               |
| URL-like string (`baseURL`, schema URL, any `scheme://`)                                                                                                                                                                                                                            | `"<url>"`                                                                                                                           |
| schema pointer (`schema`): a URL, git ref, GitHub repo, file, glob, code file or inline SDL. Local paths, git refs, URLs and request headers are never sent. A list gives its distinct tokens, and a single token when only one kind is left, so the number of pointers is not sent | `"<url>"`, `"<git>"`, `"<github>"`, `"<file:sdl>"`, `"<file:json>"`, `"<file:code>"`, `"<glob>"`, `"<inline-sdl>"` or `"<unknown>"` |
| path-like string (`rootPath`, `linkRoot`, `tmpDir`, `homepage`, anything containing `/`, `\` or a leading `.`)                                                                                                                                                                      | `"<path>"`                                                                                                                          |
| `formatter` outside the `@graphql-markdown` ecosystem (a third-party package, a local path or a URL)                                                                                                                                                                                | `"<custom-formatter>"`                                                                                                              |
| schema loaders outside `@graphql-tools` (`loaders`)                                                                                                                                                                                                                                 | `"<custom-loader>"`                                                                                                                 |
| any other string (directive names, `id`, `fallback`, front matter values)                                                                                                                                                                                                           | `"<string>"`                                                                                                                        |
| `metatags`: the number of tags and their shape are not sent                                                                                                                                                                                                                         | `"<object>"`                                                                                                                        |
| `changelog`: only that it is configured and its `source` (`git` or `snapshot`); `since`, `labels`, `file`, `badges` (including `latest` and `includeUnreleased`) and `diff` are never sent                                                                                          | `{ "source": "git" }` or `{ "source": "snapshot" }`                                                                                 |
| custom diff module in `diffMethod` (a module path or an object): the path and options are never sent                                                                                                                                                                                | `"<string>"`, or an object with keys as `<key:n>` and masked values                                                                 |
| any other array                                                                                                                                                                                                                                                                     | array of sanitized items (length preserved)                                                                                         |
| function or class instance (`outputAdapter`, hooks, decorator predicates)                                                                                                                                                                                                           | `"<function>"` or `"<object>"`                                                                                                      |
| top-level key that is not a known setting                                                                                                                                                                                                                                           | dropped (only a count is kept, `unknownKeys`)                                                                                       |

## What is never sent

- schema content: type, field or directive names, descriptions, counts
- raw paths, URLs or host names
- the number of schema pointers, or the number and shape of metatags
- git remotes, project names or package names of your project
- error messages, stack traces or custom error class names
- environment variable values (only the presence of a CI vendor variable is checked)
- any identifier: no install ID, session ID, machine ID, user ID or hash of any of them

## Privacy and GDPR

The data is designed to be anonymous: nothing can be linked to a person, a device or an installation.

- No identifiers are collected, and no IP address is read, logged, hashed or stored by the collection endpoint. Cloudflare, as network provider, sees the IP address in transit only, which is transient transport processing and not collection.
- Values are coarse (enums, booleans, major versions or mask tokens). Timestamps are stored to the hour.
- The masked configuration is stored with its keys sorted alphabetically at every level, so the order in which you wrote your settings is not kept.
- The collection endpoint applies the same `schema`, `loader` and `metatags` rules to every event it receives.
- Raw events are kept for about 3 months and then deleted automatically. After that, only aggregate daily counts remain.
- The only thing stored on your machine is `telemetry.json` in the OS config directory, with your preference, the version of the notice you saw and fingerprints of already-masked configurations used for de-duplication. It is never sent.
- As nothing is linkable to a person, there is nothing to access or erase. For questions, [open an issue](https://github.com/graphql-markdown/graphql-markdown/issues).

## Public statistics

The aggregated, anonymous usage statistics are published at [telemetry.graphql-markdown.dev](https://telemetry.graphql-markdown.dev/).

- Refreshed once a day (around 03:00 UTC). It shows the last 90 days of aggregated daily counts; that is only the display window, as the aggregate counts are kept longer than the raw events (see [Privacy and GDPR](#privacy-and-gdpr)).
- Shows the All view (local and CI runs together); the CI vs local and CI provider panels split them.
- Shows usage patterns: events and debounced activity (each configuration counted at most once a day), runs per day by package version, CI vs local runs, CI provider share, formatter share, GraphQL major version, loader kinds and the most-used settings. Generation statistics (pages, duration, errors) are not published on the page.
- Values with fewer than 5 events over the 90 days are hidden and counted as suppressed (`n<5` suppression). The rule applies to the total of each value, so daily figures of a shown value are not suppressed individually.
- Only aggregated counts are published, never individual events.
- The page is meant for people: it asks crawlers and AI agents not to index it (`robots.txt` and `noindex`, which are advisory).

## Opting out

Telemetry is disabled by any of the following. They are checked in this order, and the first match wins; **user-level and environment signals always beat project configuration**.

1. `DO_NOT_TRACK=1` or `GRAPHQL_MARKDOWN_TELEMETRY_DISABLED=1` environment variable.
2. `gqlmd telemetry disable` (writes `telemetry.json`; undo with `gqlmd telemetry enable`).
3. Automatically in test runners: `VITEST`, `JEST_WORKER_ID`, `NODE_TEST_CONTEXT` or `NODE_ENV=test`.
4. [`telemetry: false`](/docs/reference/settings#telemetry) in the GraphQL Config extension, the Docusaurus or Nuxt plugin options, or the programmatic options.
5. The `--no-telemetry` CLI flag.

`telemetry: true` only enables telemetry for programmatic use of `@graphql-markdown/core`; it never overrides any opt-out above.

Check the current state with:

```shell
gqlmd telemetry status
```

It prints, on stderr, whether telemetry is enabled, which source disabled it, the detected CI provider and the config directory.

`gqlmd telemetry` has three subcommands; `gqlmd telemetry --help` lists them:

| Command                   | Effect                                                  |
| ------------------------- | ------------------------------------------------------- |
| `gqlmd telemetry enable`  | Enable telemetry for the current user.                  |
| `gqlmd telemetry disable` | Disable telemetry for the current user.                 |
| `gqlmd telemetry status`  | Show whether telemetry is enabled and what disables it. |

### GitHub Actions

```yaml
env:
  GRAPHQL_MARKDOWN_TELEMETRY_DISABLED: "1"
```

## CI behaviour

Telemetry is enabled in CI by default, and reported separately so CI and local usage can be told apart (including docs builds on Vercel, Netlify and Cloudflare Pages).

- `ci: true` is sent together with `ciProvider` (`github-actions`, `gitlab`, `circleci`, `azure-pipelines`, `jenkins`, `bitbucket`, `buildkite`, `travis`, `vercel`, `netlify`, `cloudflare-pages`, `aws-codebuild`, `teamcity`, `appveyor`, `drone`, `render` or `other` for a generic `CI`). Only the presence of each vendor's variable is checked, never its value. `CI=false` or `CI=0` means not CI.
- Home directories are ephemeral in CI, so the full notice is not shown or recorded in CI. A one-line reminder with the opt-out is printed on every CI run instead, and at most one event per provider and configuration is sent per process.
- The opt-outs above work the same way.

## Notice

The first time telemetry runs (and when the notice version changes), this is printed to stderr, bypassing any custom logger:

```text
ℹ GraphQL-Markdown collects anonymous usage data to help improve the tool.
  Sent: package/Node versions, OS, schema loader type, the settings you use,
  and the page count, duration and error type of each run.
  Custom strings, URLs and paths are masked; schema content is never sent.
  Details: https://graphql-markdown.dev/docs/reference/telemetry
  Opt out: `gqlmd telemetry disable` or DO_NOT_TRACK=1
```

In CI the full notice is never shown or recorded; only the one-line reminder below is printed. Later runs print one line, `ℹ Anonymous telemetry enabled. Opt out: gqlmd telemetry disable`. Nothing is printed when telemetry is disabled. All telemetry output goes to stderr, never stdout.

## Debug

Set `GRAPHQL_MARKDOWN_TELEMETRY_DEBUG=1` to print the exact payload to stderr **instead of sending it**:

```shell
GRAPHQL_MARKDOWN_TELEMETRY_DEBUG=1 gqlmd graphql-to-doc
```

`GRAPHQL_MARKDOWN_TELEMETRY_ENDPOINT` overrides the endpoint URL. It is meant for maintainers (staging, local testing).

Telemetry never breaks a run: every error is swallowed. The config event is sent in parallel with generation; the generate event is sent when it ends and can delay the exit by at most its 1 second timeout.

## Telemetry changelog

| Payload `v` | Notice version | Changes                                                                                                                                                                                                                                                              |
| ----------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1`         | `1`            | Initial payload: package, Node and GraphQL major versions, OS, package manager, CI flag and provider, trigger, container and WSL flags, loader kind (including `git` and `github`), masked configuration; `generate` event with page count, duration and error type. |

The notice version is bumped, and the notice shown again, whenever a new category of data is added to the payload. Nothing carrying the new fields is sent before the new notice has been shown.
