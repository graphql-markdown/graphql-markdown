# telemetry

Anonymous usage telemetry hook for `buildConfig`.

Fire and forget: nothing here can throw, reject or delay the caller.

## Interfaces

### BuildConfigContext

Defined in: [packages/core/src/telemetry.ts:18](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L18)

Internal context passed by our own entry points.

#### Properties

##### defaults?

```ts
defaults?: Partial<ConfigOptions>;
```

Defined in: [packages/core/src/telemetry.ts:25](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L25)

Entry-point defaults (e.g. a framework package's formatter), applied below
GraphQL Config and configuration-file options but above GraphQL-Markdown's
built-in defaults.

##### trigger?

```ts
trigger?: TelemetryTrigger;
```

Defined in: [packages/core/src/telemetry.ts:19](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L19)

---

### GenerationReport

Defined in: [packages/core/src/telemetry.ts:43](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L43)

Outcome of a documentation generation run.

#### Properties

##### durationMs

```ts
durationMs: number;
```

Defined in: [packages/core/src/telemetry.ts:46](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L46)

##### error?

```ts
error?: unknown;
```

Defined in: [packages/core/src/telemetry.ts:48](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L48)

Error thrown by the run, if any.

##### errorType?

```ts
errorType?: string;
```

Defined in: [packages/core/src/telemetry.ts:50](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L50)

Explicit error type, takes precedence over `error`.

##### noSchema?

```ts
noSchema?: boolean;
```

Defined in: [packages/core/src/telemetry.ts:52](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L52)

The run failed without throwing because the schema could not be loaded.

##### pages

```ts
pages: number;
```

Defined in: [packages/core/src/telemetry.ts:45](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L45)

##### postError?

```ts
postError?: unknown;
```

Defined in: [packages/core/src/telemetry.ts:54](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L54)

First post-processing error, when the run completed incompletely.

##### telemetry?

```ts
telemetry?: TelemetryContext;
```

Defined in: [packages/core/src/telemetry.ts:44](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L44)

---

### TelemetryContext

Defined in: [packages/core/src/telemetry.ts:37](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L37)

Telemetry decision made once by `buildConfig`, reused at generation time.

#### Properties

##### option?

```ts
option?: boolean;
```

Defined in: [packages/core/src/telemetry.ts:39](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L39)

##### trigger?

```ts
trigger?: TelemetryTrigger;
```

Defined in: [packages/core/src/telemetry.ts:38](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L38)

---

### TelemetryReport

Defined in: [packages/core/src/telemetry.ts:28](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L28)

#### Properties

##### cliOpts

```ts
cliOpts: Maybe<CliOptions>;
```

Defined in: [packages/core/src/telemetry.ts:31](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L31)

##### configFileOpts

```ts
configFileOpts: Maybe<ConfigOptions>;
```

Defined in: [packages/core/src/telemetry.ts:29](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L29)

##### extension

```ts
extension: Maybe<ConfigOptions>;
```

Defined in: [packages/core/src/telemetry.ts:30](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L30)

##### id

```ts
id: Maybe<string>;
```

Defined in: [packages/core/src/telemetry.ts:32](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L32)

##### trigger?

```ts
trigger?: TelemetryTrigger;
```

Defined in: [packages/core/src/telemetry.ts:33](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L33)

## Functions

### reportGeneration()

```ts
function reportGeneration(report): Promise<void>;
```

Defined in: [packages/core/src/telemetry.ts:194](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L194)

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

Defined in: [packages/core/src/telemetry.ts:150](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L150)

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

Defined in: [packages/core/src/telemetry.ts:106](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/telemetry.ts#L106)

Resolves the telemetry opt-in and trigger from the configuration sources.

#### Parameters

##### report

`Pick`&lt;[`TelemetryReport`](#telemetryreport), `"cliOpts"` \| `"configFileOpts"` \| `"extension"` \| `"trigger"`&gt;

#### Returns

[`TelemetryContext`](#telemetrycontext)
