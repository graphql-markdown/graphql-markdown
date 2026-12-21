# watch/inputs

Classification of the inputs a watch session depends on.

## Interfaces

### PolledPointer

Defined in: packages/core/src/watch/inputs.ts:27

#### Properties

##### kind

```ts
kind: PolledKind;
```

Defined in: packages/core/src/watch/inputs.ts:28

##### pointer

```ts
pointer: string;
```

Defined in: packages/core/src/watch/inputs.ts:29

---

### WatchConfigInput

Defined in: packages/core/src/watch/inputs.ts:43

Subset of the built configuration the watcher cares about.

#### Properties

##### diffMethod?

```ts
diffMethod?: unknown;
```

Defined in: packages/core/src/watch/inputs.ts:52

The resolved diff method: a local `diffMethod.module` (object form) is
restart-watched like the formatter and loader modules (L4).

##### formatter?

```ts
formatter?: unknown;
```

Defined in: packages/core/src/watch/inputs.ts:46

##### homepageLocation?

```ts
homepageLocation?: unknown;
```

Defined in: packages/core/src/watch/inputs.ts:45

##### loaders?

```ts
loaders?: unknown;
```

Defined in: packages/core/src/watch/inputs.ts:47

##### outputDir?

```ts
outputDir?: string;
```

Defined in: packages/core/src/watch/inputs.ts:53

##### schemaLocation?

```ts
schemaLocation?: unknown;
```

Defined in: packages/core/src/watch/inputs.ts:44

##### tmpDir?

```ts
tmpDir?: string;
```

Defined in: packages/core/src/watch/inputs.ts:54

---

### WatchedFile

Defined in: packages/core/src/watch/inputs.ts:10

#### Properties

##### path

```ts
path: string;
```

Defined in: packages/core/src/watch/inputs.ts:11

---

### WatchedGlob

Defined in: packages/core/src/watch/inputs.ts:14

#### Properties

##### base

```ts
base: string;
```

Defined in: packages/core/src/watch/inputs.ts:16

Static directory the pattern starts from.

##### extension?

```ts
extension?: string;
```

Defined in: packages/core/src/watch/inputs.ts:20

File extension the pattern ends with (with dot), when it has one.

##### pattern

```ts
pattern: string;
```

Defined in: packages/core/src/watch/inputs.ts:18

Full pattern, as written.

##### recursive

```ts
recursive: boolean;
```

Defined in: packages/core/src/watch/inputs.ts:22

Whether the pattern reaches below its base directory (`**` or a `/`).

---

### WatchInputs

Defined in: packages/core/src/watch/inputs.ts:32

#### Properties

##### exclude

```ts
exclude: string[];
```

Defined in: packages/core/src/watch/inputs.ts:39

Directory names or absolute paths never watched.

##### files

```ts
files: WatchedFile[];
```

Defined in: packages/core/src/watch/inputs.ts:33

##### globs

```ts
globs: WatchedGlob[];
```

Defined in: packages/core/src/watch/inputs.ts:34

##### polled

```ts
polled: PolledPointer[];
```

Defined in: packages/core/src/watch/inputs.ts:35

##### restart

```ts
restart: string[];
```

Defined in: packages/core/src/watch/inputs.ts:37

Paths whose change requires a process restart.

---

### WatchInputsOptions

Defined in: packages/core/src/watch/inputs.ts:57

#### Properties

##### configFilepath?

```ts
configFilepath?: string;
```

Defined in: packages/core/src/watch/inputs.ts:58

##### extraRestartPaths?

```ts
extraRestartPaths?: string[];
```

Defined in: packages/core/src/watch/inputs.ts:59

## Type Aliases

### PolledKind

```ts
type PolledKind = "git" | "github" | "other" | "url";
```

Defined in: packages/core/src/watch/inputs.ts:25

## Functions

### resolveWatchInputs()

```ts
function resolveWatchInputs(config, options?): WatchInputs;
```

Defined in: packages/core/src/watch/inputs.ts:195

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
