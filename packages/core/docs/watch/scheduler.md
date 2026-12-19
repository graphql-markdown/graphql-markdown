# watch/scheduler

Debounced, serialised run scheduler.

The printer and the event emitter are process singletons, so every
scheduler shares one lock: two runs never overlap, whoever started them.

## Interfaces

### Scheduler

Defined in: [packages/core/src/watch/scheduler.ts:20](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/scheduler.ts#L20)

#### Properties

##### close

```ts
close: () => Promise<void>;
```

Defined in: [packages/core/src/watch/scheduler.ts:22](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/scheduler.ts#L22)

###### Returns

`Promise`&lt;`void`&gt;

##### trigger

```ts
trigger: (reason) => void;
```

Defined in: [packages/core/src/watch/scheduler.ts:21](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/scheduler.ts#L21)

###### Parameters

###### reason

`string`

###### Returns

`void`

---

### SchedulerOptions

Defined in: [packages/core/src/watch/scheduler.ts:14](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/scheduler.ts#L14)

#### Properties

##### debounceMs?

```ts
debounceMs?: number;
```

Defined in: [packages/core/src/watch/scheduler.ts:15](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/scheduler.ts#L15)

##### onError?

```ts
onError?: (error) => void;
```

Defined in: [packages/core/src/watch/scheduler.ts:17](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/scheduler.ts#L17)

###### Parameters

###### error

`unknown`

###### Returns

`void`

##### run

```ts
run: (reasons) => void | Promise<void>;
```

Defined in: [packages/core/src/watch/scheduler.ts:16](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/scheduler.ts#L16)

###### Parameters

###### reasons

`string`[]

###### Returns

`void` \| `Promise`&lt;`void`&gt;

## Functions

### createScheduler()

```ts
function createScheduler(options): Scheduler;
```

Defined in: [packages/core/src/watch/scheduler.ts:38](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/scheduler.ts#L38)

Creates a scheduler.

#### Parameters

##### options

[`SchedulerOptions`](#scheduleroptions)

Debounce delay, run callback and error callback.

#### Returns

[`Scheduler`](#scheduler)

`trigger` to request a run and `close` to stop and drain.
