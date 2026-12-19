# watch/session

Watch session: regenerates the documentation when the schema, or the
configuration it depends on, changes.

## Interfaces

### WatchRunInfo

Defined in: [packages/core/src/watch/session.ts:48](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L48)

Outcome of one run, handed to `onAfterRun`.

#### Properties

##### error?

```ts
error?: unknown;
```

Defined in: [packages/core/src/watch/session.ts:62](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L62)

Error that made the run fail; the previous output is kept.

##### outputDir?

```ts
outputDir?: string;
```

Defined in: [packages/core/src/watch/session.ts:60](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L60)

Output folder of the run's resolved config; absent when the config failed to build.

##### pages

```ts
pages: number;
```

Defined in: [packages/core/src/watch/session.ts:54](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L54)

Pages generated.

##### reasons

```ts
reasons: string[];
```

Defined in: [packages/core/src/watch/session.ts:50](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L50)

What triggered the run (`initial`, `poll`, or changed file paths).

##### removed

```ts
removed: number;
```

Defined in: [packages/core/src/watch/session.ts:58](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L58)

Stale files removed from the output.

##### skipped

```ts
skipped: boolean;
```

Defined in: [packages/core/src/watch/session.ts:52](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L52)

The run found nothing to regenerate.

##### written

```ts
written: number;
```

Defined in: [packages/core/src/watch/session.ts:56](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L56)

Files written to the output.

---

### WatchSession

Defined in: [packages/core/src/watch/session.ts:99](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L99)

Handle on a running session.

#### Properties

##### close

```ts
close: () => Promise<void>;
```

Defined in: [packages/core/src/watch/session.ts:101](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L101)

Stops watching and waits for the run in flight.

###### Returns

`Promise`&lt;`void`&gt;

---

### WatchSessionParams

Defined in: [packages/core/src/watch/session.ts:66](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L66)

Parameters of [startWatchSession](#startwatchsession).

#### Properties

##### clean?

```ts
clean?: boolean;
```

Defined in: [packages/core/src/watch/session.ts:77](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L77)

Empty the output folder on the first run only.

##### cliOptions?

```ts
cliOptions?: CliOptions | null;
```

Defined in: [packages/core/src/watch/session.ts:69](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L69)

##### configFileOpts

```ts
configFileOpts: Maybe<ConfigOptions>;
```

Defined in: [packages/core/src/watch/session.ts:68](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L68)

Configuration-file options, as given to `buildConfig`.

##### context?

```ts
context?: BuildConfigContext;
```

Defined in: [packages/core/src/watch/session.ts:72](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L72)

##### id?

```ts
id?: string | null;
```

Defined in: [packages/core/src/watch/session.ts:71](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L71)

Project id.

##### intervalSec?

```ts
intervalSec?: number;
```

Defined in: [packages/core/src/watch/session.ts:75](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L75)

Seconds between two polls of a remote schema.

##### loggerModule?

```ts
loggerModule?: string;
```

Defined in: [packages/core/src/watch/session.ts:73](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L73)

##### onAfterRun?

```ts
onAfterRun?: (info) => void;
```

Defined in: [packages/core/src/watch/session.ts:80](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L80)

###### Parameters

###### info

[`WatchRunInfo`](#watchruninfo)

###### Returns

`void`

##### onRestartRequired?

```ts
onRestartRequired?: (paths) => void;
```

Defined in: [packages/core/src/watch/session.ts:82](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L82)

Called, once the in-flight run is over, when an input needs a restart to apply.

###### Parameters

###### paths

`string`[]

###### Returns

`void`

##### onWatchPaths?

```ts
onWatchPaths?: (paths) => void;
```

Defined in: [packages/core/src/watch/session.ts:89](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L89)

**`Internal`**

Called with the local paths the session depends on, so a supervisor can
restart a crashed session when one changes.

###### Parameters

###### paths

`string`[]

###### Returns

`void`

##### signal?

```ts
signal?: AbortSignal;
```

Defined in: [packages/core/src/watch/session.ts:79](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L79)

Stops the session when aborted.

##### watchPaths?

```ts
watchPaths?: string[];
```

Defined in: [packages/core/src/watch/session.ts:95](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L95)

**`Internal`**

Extra restart-class paths (for example a framework config file).

## Functions

### startWatchSession()

```ts
function startWatchSession(params): Promise<WatchSession>;
```

Defined in: [packages/core/src/watch/session.ts:297](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/session.ts#L297)

Starts a watch session: runs the generation once, then again whenever an
input changes.

Every run goes through a fresh staging adapter and reaches the output only
when it succeeded, so a failing run keeps the last good pages. Runs report no
telemetry; the session sends one config event and one generate event.

#### Parameters

##### params

[`WatchSessionParams`](#watchsessionparams)

Configuration, flags and callbacks.

#### Returns

`Promise`&lt;[`WatchSession`](#watchsession)&gt;

A handle to stop the session.

#### Throws

When the first run fails, or the poll interval is below the minimum.
