# watch/session

Watch session: regenerates the documentation when the schema, or the
configuration it depends on, changes.

## Interfaces

### WatchRunInfo

Defined in: packages/core/src/watch/session.ts:51

Outcome of one run, handed to `onAfterRun`.

#### Properties

##### error?

```ts
error?: unknown;
```

Defined in: packages/core/src/watch/session.ts:65

Error that made the run fail; the previous output is kept.

##### outputDir?

```ts
outputDir?: string;
```

Defined in: packages/core/src/watch/session.ts:63

Output folder of the run's resolved config; absent when the config failed to build.

##### pages

```ts
pages: number;
```

Defined in: packages/core/src/watch/session.ts:57

Pages generated.

##### reasons

```ts
reasons: string[];
```

Defined in: packages/core/src/watch/session.ts:53

What triggered the run (`initial`, `poll`, or changed file paths).

##### removed

```ts
removed: number;
```

Defined in: packages/core/src/watch/session.ts:61

Stale files removed from the output.

##### skipped

```ts
skipped: boolean;
```

Defined in: packages/core/src/watch/session.ts:55

The run found nothing to regenerate.

##### written

```ts
written: number;
```

Defined in: packages/core/src/watch/session.ts:59

Files written to the output.

---

### WatchSession

Defined in: packages/core/src/watch/session.ts:102

Handle on a running session.

#### Properties

##### close

```ts
close: () => Promise<void>;
```

Defined in: packages/core/src/watch/session.ts:104

Stops watching and waits for the run in flight.

###### Returns

`Promise`&lt;`void`&gt;

---

### WatchSessionParams

Defined in: packages/core/src/watch/session.ts:69

Parameters of [startWatchSession](#startwatchsession).

#### Properties

##### clean?

```ts
clean?: boolean;
```

Defined in: packages/core/src/watch/session.ts:80

Empty the output folder on the first run only.

##### cliOptions?

```ts
cliOptions?: CliOptions | null;
```

Defined in: packages/core/src/watch/session.ts:72

##### configFileOpts

```ts
configFileOpts: Maybe<ConfigOptions>;
```

Defined in: packages/core/src/watch/session.ts:71

Configuration-file options, as given to `buildConfig`.

##### context?

```ts
context?: BuildConfigContext;
```

Defined in: packages/core/src/watch/session.ts:75

##### id?

```ts
id?: string | null;
```

Defined in: packages/core/src/watch/session.ts:74

Project id.

##### intervalSec?

```ts
intervalSec?: number;
```

Defined in: packages/core/src/watch/session.ts:78

Seconds between two polls of a remote schema.

##### loggerModule?

```ts
loggerModule?: string;
```

Defined in: packages/core/src/watch/session.ts:76

##### onAfterRun?

```ts
onAfterRun?: (info) => void;
```

Defined in: packages/core/src/watch/session.ts:83

###### Parameters

###### info

[`WatchRunInfo`](#watchruninfo)

###### Returns

`void`

##### onRestartRequired?

```ts
onRestartRequired?: (paths) => void;
```

Defined in: packages/core/src/watch/session.ts:85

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

Defined in: packages/core/src/watch/session.ts:92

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

Defined in: packages/core/src/watch/session.ts:82

Stops the session when aborted.

##### watchPaths?

```ts
watchPaths?: string[];
```

Defined in: packages/core/src/watch/session.ts:98

**`Internal`**

Extra restart-class paths (for example a framework config file).

## Functions

### startWatchSession()

```ts
function startWatchSession(params): Promise<WatchSession>;
```

Defined in: packages/core/src/watch/session.ts:327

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
