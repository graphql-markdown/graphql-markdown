# watch/poll-messages

Messages shown when polling a remote schema fails.

## Functions

### pollerDownMessage()

```ts
function pollerDownMessage(error, info?): string;
```

Defined in: [packages/core/src/watch/poll-messages.ts:26](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/poll-messages.ts#L26)

Builds the message logged when a polled schema becomes unreachable.

#### Parameters

##### error

`unknown`

Error raised by the failed load.

##### info?

[`PollerStateInfo`](poller.md#pollerstateinfo)

Failure hint reported by the poller.

#### Returns

`string`

The message, with a hint on what to check when one is known.
