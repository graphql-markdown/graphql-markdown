---
sidebar_position: 35
pagination_prev: null
pagination_next: null
description: Regenerate the GraphQL documentation when the schema changes, with --watch. Local files, remote polling, automatic restarts and how to run it next to a framework dev server.
keywords:
  - GraphQL-Markdown watch mode
  - regenerate on schema change
  - remote schema polling
  - gqlmd --watch
---

# Watch mode

`--watch` regenerates the documentation each time the schema changes, so you can edit a schema and see the pages update while a framework dev server is running. It is for development only: use a normal run in CI and for production builds.

```shell
npx gqlmd graphql-to-doc --watch
```

With Docusaurus, run `npx docusaurus graphql-to-doc --watch` in one terminal and `npx docusaurus start` in another. Press `Ctrl+C` to stop: the run in progress finishes first, and the command exits with code 0. With the Nuxt theme, `nuxt dev` watches the schema by itself, see [Reload on schema changes](/docs/guides/nuxt#reload-on-schema-changes).

## What triggers a run

| Input                                                                                                                                                      | How it is detected         | What happens                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------- |
| Local schema files and glob patterns, the `homepage` file, a YAML or JSON [GraphQL Config](/docs/reference/configuration) file                             | File changes               | The documentation is regenerated         |
| `http(s)://`, `github:`, `git:` and custom loader pointers                                                                                                 | [Polling](#remote-schemas) | The documentation is regenerated         |
| A JavaScript or TypeScript config file, a local formatter or loader module, a code-first schema module, the Docusaurus site config (`docusaurus.config.*`) | File changes               | The command [restarts itself](#restarts) |

A save is debounced (200 ms), so one save gives one run. A run that finds the schema, the settings and the `homepage` file unchanged is skipped.

## Pages stay consistent

Each run writes to memory first, and reaches the output folder only when it succeeded:

- When a run fails (a syntax error in the schema, for example), the error is logged, the last good pages stay, and watching continues. Fix the file and save. The first run is different, see [Restarts](#restarts).
- Pages of types that no longer exist are removed, and navigation files such as DocFX `toc.yml` are rebuilt, not patched.
- Nothing is removed when the schema cannot be loaded or when a run produces no page.
- With a custom [`outputAdapter`](/docs/reference/output-adapter) that has no `removeFile`, stale pages are not removed. The run lists them in a warning instead.

Each run is staged in memory. A formatter hook that reads or writes pages directly on disk sees missing or stale pages: use `event.data.outputAdapter` instead.

[`force`](/docs/reference/settings#force) applies to the first run only.

### Start from a clean folder

Pages left from before the session are not tracked, so a type removed while nothing was watching keeps its page. Use `--watch-clean` to empty the output folder on the first run:

```shell
npx gqlmd graphql-to-doc --watch --watch-clean
```

## Remote schemas

A remote schema cannot be watched on disk, so it is polled. The default interval is 60 seconds:

```shell
npx gqlmd graphql-to-doc --watch --watch-interval 30
```

- The minimum is 20 seconds. A lower value throws.
- `github:` pointers are polled at most once a minute, to stay far from GitHub's rate limit (the loader needs `GITHUB_TOKEN`). A lower interval is raised to 60 seconds, with a notice.
- A poll goes through the same pipeline as a normal run: your loaders, headers, tokens and `${ENV}` substitutions. Environment changes after the start need a restart.
- The start log lists the polled pointers with credentials masked.
- Polling pauses while a run is in progress. A schema reordered by the endpoint counts as a change.

### When the endpoint is down

Failures are logged once, when the endpoint goes down, and once when it is back. Polling then backs off (up to 5 minutes, or the interval if longer). The last good pages stay.

| Failure           | Hint in the message                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------ |
| 401 or 403        | Check the loader headers or token.                                                         |
| 404               | Check the URL or path.                                                                     |
| 404 on a git host | Also: for a private repository, check the token can read it (GitHub answers 404, not 403). |

If the remote schema is down at the first run but other pointers are local files, the command starts with the local ones and picks up the rest at the first successful poll. Otherwise the first run fails and the endpoint is not polled: the command waits until you save one of the files it depends on (the configuration file, for example), then tries again. With no file to wait for, it exits with code 1. See [Restarts](#restarts).

When a schema mixes local and remote pointers, any trigger reloads the whole pointer set.

## Restarts

Some inputs cannot be reloaded without a new process. When one changes, the command finishes the run in progress and starts again by itself, with the same arguments. The pages on disk are kept until the restarted command regenerates them.

When the first run fails, at the start of the command or after a restart, the command stays open: it waits until you save one of the files it depends on, then starts again. Fix the file and save. If there is no file to wait for (only a remote schema and no configuration file, for example), it exits with code 1: fix the problem and run it again.

With Docusaurus, the site configuration is one of these files, so the command waits. The exception is a `docusaurus.config.*` that cannot be loaded when you start the command: Docusaurus then stops before the command runs.

When a later run fails, the command keeps watching, as described in [Pages stay consistent](#pages-stay-consistent).

When you call `watchGraphQLMarkdown` from your own code, nothing restarts by itself: pass `onRestartRequired(paths)` to decide what to do. Without it, a "restart to apply" message is logged.

## Use it from code

```ts
import { watchGraphQLMarkdown } from "@graphql-markdown/cli";

const controller = new AbortController();

const watcher = await watchGraphQLMarkdown(
  { id: "default" },
  { watchInterval: 30 },
  undefined,
  undefined,
  {
    signal: controller.signal,
    onAfterRun: ({ pages, skipped, error }) =>
      console.log({ pages, skipped, error }),
    onRestartRequired: (paths) => console.log("restart to apply", paths),
  },
);

await watcher.close();
```

`close()` waits for the run in progress. The first run throws when it fails.

## Limits

- Development only. Run a normal generation in CI.
- When the first run fails and the schema is a glob pattern, saving a schema file does not start the command again. Save the configuration file, or stop the command and run it again. With no file to wait for (no configuration file, for example), the command exits with code 1: run it again.
- A JavaScript or TypeScript configuration file, including `docusaurus.config.*`, that is saved while the command is loading it is not detected. Save it again once the command is watching.
- `--watch` cannot be set in a configuration file and cannot be combined with `--print-config`. `--watch-interval` and `--watch-clean` require `--watch`.
- A pages directory you edited by hand is overwritten by the run that regenerates it.
- Telemetry sends one `config` event and one `generate` event for the first run of a session; reruns, polls and restarts send none. See [telemetry](/docs/reference/telemetry#watch-mode).
