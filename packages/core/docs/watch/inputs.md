# watch/inputs

Classification of the inputs a watch session depends on.

## Interfaces

### PolledPointer

Defined in: [packages/core/src/watch/inputs.ts:27](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L27)

#### Properties

##### kind

```ts
kind: PolledKind;
```

Defined in: [packages/core/src/watch/inputs.ts:28](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L28)

##### pointer

```ts
pointer: string;
```

Defined in: [packages/core/src/watch/inputs.ts:29](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L29)

---

### WatchConfigInput

Defined in: [packages/core/src/watch/inputs.ts:43](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L43)

Subset of the built configuration the watcher cares about.

#### Properties

##### formatter?

```ts
formatter?: unknown;
```

Defined in: [packages/core/src/watch/inputs.ts:46](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L46)

##### homepageLocation?

```ts
homepageLocation?: unknown;
```

Defined in: [packages/core/src/watch/inputs.ts:45](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L45)

##### loaders?

```ts
loaders?: unknown;
```

Defined in: [packages/core/src/watch/inputs.ts:47](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L47)

##### outputDir?

```ts
outputDir?: string;
```

Defined in: [packages/core/src/watch/inputs.ts:48](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L48)

##### schemaLocation?

```ts
schemaLocation?: unknown;
```

Defined in: [packages/core/src/watch/inputs.ts:44](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L44)

##### tmpDir?

```ts
tmpDir?: string;
```

Defined in: [packages/core/src/watch/inputs.ts:49](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L49)

---

### WatchedFile

Defined in: [packages/core/src/watch/inputs.ts:10](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L10)

#### Properties

##### path

```ts
path: string;
```

Defined in: [packages/core/src/watch/inputs.ts:11](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L11)

---

### WatchedGlob

Defined in: [packages/core/src/watch/inputs.ts:14](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L14)

#### Properties

##### base

```ts
base: string;
```

Defined in: [packages/core/src/watch/inputs.ts:16](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L16)

Static directory the pattern starts from.

##### extension?

```ts
extension?: string;
```

Defined in: [packages/core/src/watch/inputs.ts:20](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L20)

File extension the pattern ends with (with dot), when it has one.

##### pattern

```ts
pattern: string;
```

Defined in: [packages/core/src/watch/inputs.ts:18](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L18)

Full pattern, as written.

##### recursive

```ts
recursive: boolean;
```

Defined in: [packages/core/src/watch/inputs.ts:22](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L22)

Whether the pattern reaches below its base directory (`**` or a `/`).

---

### WatchInputs

Defined in: [packages/core/src/watch/inputs.ts:32](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L32)

#### Properties

##### exclude

```ts
exclude: string[];
```

Defined in: [packages/core/src/watch/inputs.ts:39](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L39)

Directory names or absolute paths never watched.

##### files

```ts
files: WatchedFile[];
```

Defined in: [packages/core/src/watch/inputs.ts:33](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L33)

##### globs

```ts
globs: WatchedGlob[];
```

Defined in: [packages/core/src/watch/inputs.ts:34](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L34)

##### polled

```ts
polled: PolledPointer[];
```

Defined in: [packages/core/src/watch/inputs.ts:35](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L35)

##### restart

```ts
restart: string[];
```

Defined in: [packages/core/src/watch/inputs.ts:37](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L37)

Paths whose change requires a process restart.

---

### WatchInputsOptions

Defined in: [packages/core/src/watch/inputs.ts:52](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L52)

#### Properties

##### configFilepath?

```ts
configFilepath?: string;
```

Defined in: [packages/core/src/watch/inputs.ts:53](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L53)

##### extraRestartPaths?

```ts
extraRestartPaths?: string[];
```

Defined in: [packages/core/src/watch/inputs.ts:54](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L54)

## Type Aliases

### PolledKind

```ts
type PolledKind = "git" | "github" | "other" | "url";
```

Defined in: [packages/core/src/watch/inputs.ts:25](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L25)

## Functions

### resolveWatchInputs()

```ts
function resolveWatchInputs(config, options?): WatchInputs;
```

Defined in: [packages/core/src/watch/inputs.ts:181](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/inputs.ts#L181)

Sorts the inputs of a built configuration into watched files, watched globs,
polled pointers and restart-class paths.

#### Parameters

##### config

[`WatchConfigInput`](#watchconfiginput)

Built configuration (or a subset of it).

##### options?

[`WatchInputsOptions`](#watchinputsoptions) = `{}`

Config file path and additional restart-class paths.

#### Returns

[`WatchInputs`](#watchinputs)

The classified inputs and the exclusion list.
