# telemetry

Anonymous usage telemetry hook for `buildConfig`.

Fire and forget: nothing here can throw, reject or delay the caller.

## Interfaces

### BuildConfigContext

Defined in: packages/core/src/telemetry.ts:18

Internal context passed by our own entry points.

#### Properties

##### defaults?

```ts
defaults?: Partial<ConfigOptions>;
```

Defined in: packages/core/src/telemetry.ts:25

Entry-point defaults (e.g. a framework package's formatter), applied below
GraphQL Config and configuration-file options but above GraphQL-Markdown's
built-in defaults.

##### skipTelemetry?

```ts
skipTelemetry?: boolean;
```

Defined in: packages/core/src/telemetry.ts:27

Skips the telemetry report, for runs that only print the configuration.

##### trigger?

```ts
trigger?: TelemetryTrigger;
```

Defined in: packages/core/src/telemetry.ts:19

---

### GenerationReport

Defined in: packages/core/src/telemetry.ts:47

Outcome of a documentation generation run.

#### Properties

##### durationMs

```ts
durationMs: number;
```

Defined in: packages/core/src/telemetry.ts:50

##### error?

```ts
error?: unknown;
```

Defined in: packages/core/src/telemetry.ts:52

Error thrown by the run, if any.

##### errorType?

```ts
errorType?: string;
```

Defined in: packages/core/src/telemetry.ts:54

Explicit error type, takes precedence over `error`.

##### noSchema?

```ts
noSchema?: boolean;
```

Defined in: packages/core/src/telemetry.ts:56

The run failed without throwing because the schema could not be loaded.

##### pages

```ts
pages: number;
```

Defined in: packages/core/src/telemetry.ts:49

##### postError?

```ts
postError?: unknown;
```

Defined in: packages/core/src/telemetry.ts:58

First post-processing error, when the run completed incompletely.

##### telemetry?

```ts
telemetry?: TelemetryContext;
```

Defined in: packages/core/src/telemetry.ts:48

---

### TelemetryContext

Defined in: packages/core/src/telemetry.ts:41

Telemetry decision made once by `buildConfig`, reused at generation time.

#### Properties

##### option?

```ts
option?: boolean;
```

Defined in: packages/core/src/telemetry.ts:43

##### trigger?

```ts
trigger?: TelemetryTrigger;
```

Defined in: packages/core/src/telemetry.ts:42

---

### TelemetryReport

Defined in: packages/core/src/telemetry.ts:30

#### Properties

##### cliOpts

```ts
cliOpts: Maybe<CliOptions>;
```

Defined in: packages/core/src/telemetry.ts:33

##### configFileOpts

```ts
configFileOpts: Maybe<ConfigOptions>;
```

Defined in: packages/core/src/telemetry.ts:31

##### extension

```ts
extension: Maybe<ConfigOptions>;
```

Defined in: packages/core/src/telemetry.ts:32

##### id

```ts
id: Maybe<string>;
```

Defined in: packages/core/src/telemetry.ts:34

##### skip?

```ts
skip?: boolean;
```

Defined in: packages/core/src/telemetry.ts:37

Skips the report, for runs that only print the configuration.

##### trigger?

```ts
trigger?: TelemetryTrigger;
```

Defined in: packages/core/src/telemetry.ts:35

## Functions

### reportGeneration()

```ts
function reportGeneration(report): Promise<void>;
```

Defined in: packages/core/src/telemetry.ts:201

Reports the outcome of a generation run.
Never throws and never rejects.

#### Parameters

##### report

[`GenerationReport`](#generationreport)

#### Returns

`Promise`&lt;`void`&gt;

---

### reportTelemetry()

```ts
function reportTelemetry(report): Promise<void>;
```

Defined in: packages/core/src/telemetry.ts:154

Reports the resolved configuration once per distinct config and process.
Never throws and never rejects.

#### Parameters

##### report

[`TelemetryReport`](#telemetryreport)

#### Returns

`Promise`&lt;`void`&gt;

---

### resolveTelemetryContext()

```ts
function resolveTelemetryContext(report): TelemetryContext;
```

Defined in: packages/core/src/telemetry.ts:110

Resolves the telemetry opt-in and trigger from the configuration sources.

#### Parameters

##### report

`Pick`&lt;[`TelemetryReport`](#telemetryreport), `"cliOpts"` \| `"configFileOpts"` \| `"extension"` \| `"trigger"`&gt;

#### Returns

[`TelemetryContext`](#telemetrycontext)
