# watch/poller-registry

Shares one poller between sessions that watch the same remote schema.

## Interfaces

### PollerLease

Defined in: [packages/core/src/watch/poller-registry.ts:20](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller-registry.ts#L20)

Handle on a shared poller, scoped to one session.

#### Properties

##### pause

```ts
pause: () => void;
```

Defined in: [packages/core/src/watch/poller-registry.ts:22](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller-registry.ts#L22)

Pauses polling while this session runs; the poller resumes when every holder resumed.

###### Returns

`void`

##### release

```ts
release: () => void;
```

Defined in: [packages/core/src/watch/poller-registry.ts:25](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller-registry.ts#L25)

Stops listening; the poller closes with its last lease.

###### Returns

`void`

##### resume

```ts
resume: () => void;
```

Defined in: [packages/core/src/watch/poller-registry.ts:23](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller-registry.ts#L23)

###### Returns

`void`

## Functions

### leasePoller()

```ts
function leasePoller(key, create, listener): PollerLease;
```

Defined in: [packages/core/src/watch/poller-registry.ts:53](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poller-registry.ts#L53)

Leases the poller registered under `key`, creating it on first use.

#### Parameters

##### key

`string`

Identity of the polled endpoint (pointers, loaders, interval).

##### create

(`notify`) => [`Poller`](poller.md#poller)

Builds the poller, given the callback to call on a change.

##### listener

`Listener`

Called with the new schema when the endpoint changed.

#### Returns

[`PollerLease`](#pollerlease)

The lease of this session.
