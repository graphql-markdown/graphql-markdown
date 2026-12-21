# watch/poller

Interval poller for schema pointers that cannot be watched on disk.

## Interfaces

### Poller

Defined in: packages/core/src/watch/poller.ts:67

#### Properties

##### close

```ts
close: () => void;
```

Defined in: packages/core/src/watch/poller.ts:68

###### Returns

`void`

##### pause

```ts
pause: () => void;
```

Defined in: packages/core/src/watch/poller.ts:69

###### Returns

`void`

##### resume

```ts
resume: () => void;
```

Defined in: packages/core/src/watch/poller.ts:70

###### Returns

`void`

---

### PollerOptions

Defined in: packages/core/src/watch/poller.ts:41

#### Properties

##### hash

```ts
hash: (schema) => string | (Promise<string>);
```

Defined in: packages/core/src/watch/poller.ts:48

Stable hash of a schema (directives included, definition order kept).

###### Parameters

###### schema

`GraphQLSchema`

###### Returns

`string` \| `Promise`&lt;`string`&gt;

##### initialHash?

```ts
initialHash?: string;
```

Defined in: packages/core/src/watch/poller.ts:53

Hash of the schema the first run generated from. Without it, the first
poll only records a hash, so a change made before that poll goes unseen.

##### intervalSec?

```ts
intervalSec?: number;
```

Defined in: packages/core/src/watch/poller.ts:44

Seconds between polls; defaults to [DEFAULT\_POLL\_INTERVAL\_SEC](#default_poll_interval_sec).

##### load

```ts
load: (signal) => Promise<GraphQLSchema>;
```

Defined in: packages/core/src/watch/poller.ts:46

Loads the schema through the regular pipeline.

###### Parameters

###### signal

`AbortSignal`

###### Returns

`Promise`&lt;`GraphQLSchema`&gt;

##### onChange

```ts
onChange: (schema) => void;
```

Defined in: packages/core/src/watch/poller.ts:54

###### Parameters

###### schema

`GraphQLSchema`

###### Returns

`void`

##### onNotice?

```ts
onNotice?: (message) => void;
```

Defined in: packages/core/src/watch/poller.ts:60

###### Parameters

###### message

`string`

###### Returns

`void`

##### onStateChange?

```ts
onStateChange?: (state, error?, info?) => void;
```

Defined in: packages/core/src/watch/poller.ts:55

###### Parameters

###### state

[`PollerState`](#pollerstate)

###### error?

`unknown`

###### info?

[`PollerStateInfo`](#pollerstateinfo)

###### Returns

`void`

##### pointers

```ts
pointers: PolledPointer[];
```

Defined in: packages/core/src/watch/poller.ts:42

##### random?

```ts
random?: () => number;
```

Defined in: packages/core/src/watch/poller.ts:64

Random source in [0, 1), for jitter.

###### Returns

`number`

##### timeoutMs?

```ts
timeoutMs?: number;
```

Defined in: packages/core/src/watch/poller.ts:62

Per-load timeout, 10 s by default.

---

### PollerStateInfo

Defined in: packages/core/src/watch/poller.ts:34

#### Properties

##### gitHost

```ts
gitHost: boolean;
```

Defined in: packages/core/src/watch/poller.ts:38

`true` when a `github:` or `git:` pointer is polled (404 may mean no access).

##### hint?

```ts
hint?: PollerFailureHint;
```

Defined in: packages/core/src/watch/poller.ts:36

Absent when the failure is not an HTTP status we can explain.

## Type Aliases

### PollerFailureHint

```ts
type PollerFailureHint = "auth" | "not-found";
```

Defined in: packages/core/src/watch/poller.ts:32

What a failed poll most likely means, for the message shown to the user.

- `auth`: 401/403, the credentials or headers are missing or rejected.
- `not-found`: 404, the URL or path is wrong. GitHub also answers 404 for a
  private repository the token cannot read, hence `gitHost`.

---

### PollerState

```ts
type PollerState = "down" | "up";
```

Defined in: packages/core/src/watch/poller.ts:24

## Variables

### DEFAULT\_POLL\_INTERVAL\_SEC

```ts
const DEFAULT_POLL_INTERVAL_SEC: 60 = 60;
```

Defined in: packages/core/src/watch/poller.ts:12

Default seconds between two polls of a remote schema.

---

### MIN\_POLL\_INTERVAL\_SEC

```ts
const MIN_POLL_INTERVAL_SEC: 20 = 20;
```

Defined in: packages/core/src/watch/poller.ts:14

Shortest interval accepted, to keep load on remote endpoints reasonable.

## Functions

### createPoller()

```ts
function createPoller(options): Poller;
```

Defined in: packages/core/src/watch/poller.ts:145

Starts polling.

#### Parameters

##### options

[`PollerOptions`](#polleroptions)

Pointers, loader, hash and callbacks.

#### Returns

[`Poller`](#poller)

Handle with `close`, `pause` and `resume`.

#### Throws

When `intervalSec` is below the minimum.
