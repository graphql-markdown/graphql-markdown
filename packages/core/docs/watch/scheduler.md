# watch/scheduler

Debounced, serialised run scheduler.

The printer and the event emitter are process singletons, so every
scheduler shares one lock: two runs never overlap, whoever started them.

## Interfaces

### Scheduler

Defined in: packages/core/src/watch/scheduler.ts:21

#### Properties

##### close

```ts
close: () => Promise<void>;
```

Defined in: packages/core/src/watch/scheduler.ts:23

###### Returns

`Promise`&lt;`void`&gt;

##### trigger

```ts
trigger: (reason) => void;
```

Defined in: packages/core/src/watch/scheduler.ts:22

###### Parameters

###### reason

`string`

###### Returns

`void`

---

### SchedulerOptions

Defined in: packages/core/src/watch/scheduler.ts:15

#### Properties

##### debounceMs?

```ts
debounceMs?: number;
```

Defined in: packages/core/src/watch/scheduler.ts:16

##### onError?

```ts
onError?: (error) => void;
```

Defined in: packages/core/src/watch/scheduler.ts:18

###### Parameters

###### error

`unknown`

###### Returns

`void`

##### run

```ts
run: (reasons) => void | Promise<void>;
```

Defined in: packages/core/src/watch/scheduler.ts:17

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

Defined in: packages/core/src/watch/scheduler.ts:39

Creates a scheduler.

#### Parameters

##### options

[`SchedulerOptions`](#scheduleroptions)

Debounce delay, run callback and error callback.

#### Returns

[`Scheduler`](#scheduler)

`trigger` to request a run and `close` to stop and drain.
