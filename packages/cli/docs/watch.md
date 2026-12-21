# watch

Watch mode of the GraphQL Markdown CLI.

## Interfaces

### WatchHooks

Defined in: cli/src/watch/watch.ts:39

Hooks of [watchGraphQLMarkdown](#watchgraphqlmarkdown).

#### Properties

##### onAfterRun?

```ts
onAfterRun?: (info) => void;
```

Defined in: cli/src/watch/watch.ts:43

Called after every run, including the initial one and failed runs.

###### Parameters

###### info

[`WatchRunInfo`](cli.md#watchruninfo)

###### Returns

`void`

##### onRestartRequired?

```ts
onRestartRequired?: (paths) => void;
```

Defined in: cli/src/watch/watch.ts:48

Called when an input that cannot reload in-process changed (JS config,
formatter or loader module...). Without it, a "restart to apply" message is logged.

###### Parameters

###### paths

`string`[]

###### Returns

`void`

##### onWatchPaths?

```ts
onWatchPaths?: (paths) => void;
```

Defined in: cli/src/watch/watch.ts:50

**`Internal`**

Local paths the session depends on, for the CLI supervisor.

###### Parameters

###### paths

`string`[]

###### Returns

`void`

##### signal?

```ts
signal?: AbortSignal;
```

Defined in: cli/src/watch/watch.ts:41

Stops the session when aborted.

## Type Aliases

### RunContext

```ts
type RunContext = BuildConfigContext & object;
```

Defined in: cli/src/watch/watch.ts:30

Internal context set by GraphQL-Markdown entry points.

#### Type Declaration

##### watchPaths?

```ts
watchPaths?: string[];
```

**`Internal`**

Extra restart-class paths for watch mode (e.g. a framework config file).

---

### WatchHandle

```ts
type WatchHandle = WatchSession;
```

Defined in: cli/src/watch/watch.ts:36

Handle on a running watch session.

## Functions

### runWatchCommand()

```ts
function runWatchCommand(
  options,
  cliOptions,
  loggerModule?,
  context?,
): Promise<void>;
```

Defined in: cli/src/watch/watch.ts:174

Runs `--watch` for the CLI: starts the supervisor in the parent process,
and the watch loop in the child it spawns.

#### Parameters

##### options

`ConfigOptions`

Options for configuring the GraphQL Markdown CLI.

##### cliOptions

`CliOptions`

Command-line options.

##### loggerModule?

`string`

Optional logger module to use.

##### context?

[`RunContext`](#runcontext)

Optional internal context.

#### Returns

`Promise`&lt;`void`&gt;

---

### watchGraphQLMarkdown()

```ts
function watchGraphQLMarkdown(
  options,
  cliOptions?,
  loggerModule?,
  context?,
  hooks?,
): Promise<WatchSession>;
```

Defined in: cli/src/watch/watch.ts:80

Generates the documentation, then regenerates it when the schema changes.

Development only. Local schema files are watched, remote ones are polled
(`--watch-interval`). Each run reaches the output only when it succeeded and
removes the pages of types that no longer exist. This function never
restarts the process: see `onRestartRequired`.

#### Parameters

##### options

`ConfigOptions`

Options for configuring the GraphQL Markdown CLI.

##### cliOptions?

`CliOptions`

Command-line options (`watchInterval`, `watchClean`...).

##### loggerModule?

`string`

Optional logger module to use.

##### context?

[`RunContext`](#runcontext)

Optional internal context (telemetry trigger, entry-point defaults).

##### hooks?

[`WatchHooks`](#watchhooks) = `{}`

Abort signal and callbacks.

#### Returns

`Promise`&lt;`WatchSession`&gt;

A handle whose `close()` stops watching and waits for the run in flight.

#### Throws

When the flags are inconsistent or the first run fails.

#### Example

```typescript
const watcher = await watchGraphQLMarkdown(
  { id: "default" },
  { watchInterval: 30 },
);
await watcher.close();
```
