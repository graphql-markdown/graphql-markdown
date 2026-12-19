# watch/poller

Interval poller for schema pointers that cannot be watched on disk.

## Interfaces

### Poller

Defined in: [packages/core/src/watch/poller.ts:67](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L67)

#### Properties

##### close

```ts
close: () => void;
```

Defined in: [packages/core/src/watch/poller.ts:68](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L68)

###### Returns

`void`

##### pause

```ts
pause: () => void;
```

Defined in: [packages/core/src/watch/poller.ts:69](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L69)

###### Returns

`void`

##### resume

```ts
resume: () => void;
```

Defined in: [packages/core/src/watch/poller.ts:70](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L70)

###### Returns

`void`

---

### PollerOptions

Defined in: [packages/core/src/watch/poller.ts:41](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L41)

#### Properties

##### hash

```ts
hash: (schema) => string | (Promise<string>);
```

Defined in: [packages/core/src/watch/poller.ts:48](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L48)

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

Defined in: [packages/core/src/watch/poller.ts:53](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L53)

Hash of the schema the first run generated from. Without it, the first
poll only records a hash, so a change made before that poll goes unseen.

##### intervalSec?

```ts
intervalSec?: number;
```

Defined in: [packages/core/src/watch/poller.ts:44](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L44)

Seconds between polls; defaults to [DEFAULT\_POLL\_INTERVAL\_SEC](#default_poll_interval_sec).

##### load

```ts
load: (signal) => Promise<GraphQLSchema>;
```

Defined in: [packages/core/src/watch/poller.ts:46](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L46)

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

Defined in: [packages/core/src/watch/poller.ts:54](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L54)

###### Parameters

###### schema

`GraphQLSchema`

###### Returns

`void`

##### onNotice?

```ts
onNotice?: (message) => void;
```

Defined in: [packages/core/src/watch/poller.ts:60](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L60)

###### Parameters

###### message

`string`

###### Returns

`void`

##### onStateChange?

```ts
onStateChange?: (state, error?, info?) => void;
```

Defined in: [packages/core/src/watch/poller.ts:55](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L55)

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

Defined in: [packages/core/src/watch/poller.ts:42](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L42)

##### random?

```ts
random?: () => number;
```

Defined in: [packages/core/src/watch/poller.ts:64](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L64)

Random source in [0, 1), for jitter.

###### Returns

`number`

##### timeoutMs?

```ts
timeoutMs?: number;
```

Defined in: [packages/core/src/watch/poller.ts:62](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L62)

Per-load timeout, 10 s by default.

---

### PollerStateInfo

Defined in: [packages/core/src/watch/poller.ts:34](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L34)

#### Properties

##### gitHost

```ts
gitHost: boolean;
```

Defined in: [packages/core/src/watch/poller.ts:38](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L38)

`true` when a `github:` or `git:` pointer is polled (404 may mean no access).

##### hint?

```ts
hint?: PollerFailureHint;
```

Defined in: [packages/core/src/watch/poller.ts:36](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L36)

Absent when the failure is not an HTTP status we can explain.

## Type Aliases

### PollerFailureHint

```ts
type PollerFailureHint = "auth" | "not-found";
```

Defined in: [packages/core/src/watch/poller.ts:32](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L32)

What a failed poll most likely means, for the message shown to the user.

- `auth`: 401/403, the credentials or headers are missing or rejected.
- `not-found`: 404, the URL or path is wrong. GitHub also answers 404 for a
  private repository the token cannot read, hence `gitHost`.

---

### PollerState

```ts
type PollerState = "down" | "up";
```

Defined in: [packages/core/src/watch/poller.ts:24](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L24)

## Variables

### DEFAULT\_POLL\_INTERVAL\_SEC

```ts
const DEFAULT_POLL_INTERVAL_SEC: 60 = 60;
```

Defined in: [packages/core/src/watch/poller.ts:12](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L12)

Default seconds between two polls of a remote schema.

---

### MIN\_POLL\_INTERVAL\_SEC

```ts
const MIN_POLL_INTERVAL_SEC: 20 = 20;
```

Defined in: [packages/core/src/watch/poller.ts:14](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L14)

Shortest interval accepted, to keep load on remote endpoints reasonable.

## Functions

### createPoller()

```ts
function createPoller(options): Poller;
```

Defined in: [packages/core/src/watch/poller.ts:150](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller.ts#L150)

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
