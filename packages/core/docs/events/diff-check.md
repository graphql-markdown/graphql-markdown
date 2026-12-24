# events/diff-check

Diff checking event class.

## Events

### DiffCheckEvent

Defined in: packages/core/src/events/diff-check.ts:44

Event emitted before/after checking schema differences.

The mutable `output` field holds the decision whether documentation output
should be generated (initially the result of the change check). An
`afterCheckDiffHook` handler may set `event.output = false` to skip
generation, or `true` to force it.

#### Remarks

- **AFTER_CHECK**: `output` is mutable and authoritative. When multiple
  hooks handle the same event, **last writer wins**: each handler receives
  the event with the value left by the previous handler, and the final
  value after all handlers have run is the one acted on. Setting
  `event.output = false` vetoes generation even when the output directory
  is empty — and even when the diff itself reported no changes: the veto
  is detected from the hook _writing_ `output`, not from a value change
  (L3), so writing `false` on an already-`false` decision still vetoes.
  By default the veto skips only type page generation: the changelog page
  is still written (it has its own notion of change). A hook handler may
  set `event.data.skipChangelogOnVeto = true` to make the changelog page
  respect the veto too, skipping both the changelog page and the type
  pages (tech lead decision 2C).
- **BEFORE_CHECK**: `output` is read-only in practice. It defaults to
  `true` and any value a hook assigns is discarded — the decision is
  carried by a fresh event constructed for AFTER_CHECK. Hooks should not
  rely on mutating `output` on the BEFORE_CHECK event.

#### Extends

- `DataOutputEvent`&lt;[`DiffCheckEventData`](#diffcheckeventdata-1), `boolean`&gt;

#### Constructors

##### Constructor

```ts
new DiffCheckEvent(
   data,
   output?,
   options?
): DiffCheckEvent;
```

Defined in: packages/core/src/events/diff-check.ts:53

###### Parameters

###### data

[`DiffCheckEventData`](#diffcheckeventdata-1)

The payload of the event.

###### output?

`boolean`

Whether documentation should be generated.

###### options?

`CancellableEventOptions`

Event options.

###### Returns

[`DiffCheckEvent`](#diffcheckevent)

###### Overrides

`DataOutputEvent<DiffCheckEventData, boolean>.constructor`

##### Constructor

```ts
new DiffCheckEvent(data, options?): DiffCheckEvent;
```

Defined in: packages/core/src/events/diff-check.ts:62

###### Parameters

###### data

[`DiffCheckEventData`](#diffcheckeventdata-1)

###### options?

`CancellableEventOptions`

###### Returns

[`DiffCheckEvent`](#diffcheckevent)

###### Deprecated

Pass `output` before the options:
`new DiffCheckEvent(data, true, options)`.

###### Overrides

`DataOutputEvent<DiffCheckEventData, boolean>.constructor`

#### Properties

##### data

```ts
readonly data: DiffCheckEventData;
```

Defined in: packages/utils/dist/events.d.ts:111

Read-only event data payload.

###### Inherited from

`DataOutputEvent.data`

##### output

```ts
output: boolean;
```

Defined in: packages/utils/dist/events.d.ts:127

The generated output.
Handlers can modify this property to change the final result.

###### Inherited from

`DataOutputEvent.output`

#### Accessors

##### defaultAction

###### Get Signature

```ts
get defaultAction(): DefaultAction | undefined;
```

Defined in: packages/utils/dist/events.d.ts:78

Gets the default action function if one was provided.

###### Returns

`DefaultAction` \| `undefined`

###### Inherited from

`DataOutputEvent.defaultAction`

##### defaultPrevented

###### Get Signature

```ts
get defaultPrevented(): boolean;
```

Defined in: packages/utils/dist/events.d.ts:70

Gets whether the default action has been prevented.

###### Returns

`boolean`

###### Set Signature

```ts
set defaultPrevented(value): void;
```

Defined in: packages/utils/dist/events.d.ts:82

Allows setting defaultPrevented to true directly.

###### Parameters

###### value

`boolean`

###### Returns

`void`

###### Inherited from

`DataOutputEvent.defaultPrevented`

##### propagationStopped

###### Get Signature

```ts
get propagationStopped(): boolean;
```

Defined in: packages/utils/dist/events.d.ts:74

Gets whether propagation has been stopped.

###### Returns

`boolean`

###### Set Signature

```ts
set propagationStopped(value): void;
```

Defined in: packages/utils/dist/events.d.ts:86

Allows setting propagationStopped to true directly.

###### Parameters

###### value

`boolean`

###### Returns

`void`

###### Inherited from

`DataOutputEvent.propagationStopped`

#### Methods

##### preventDefault()

```ts
preventDefault(): void;
```

Defined in: packages/utils/dist/events.d.ts:91

Prevents the default action from executing.
Only works if the event is cancellable.

###### Returns

`void`

###### Inherited from

`DataOutputEvent.preventDefault`

##### runDefaultAction()

```ts
runDefaultAction(): Promise<void>;
```

Defined in: packages/utils/dist/events.d.ts:100

Executes the default action for an event if it hasn't been prevented.

###### Returns

`Promise`&lt;`void`&gt;

###### Inherited from

`DataOutputEvent.runDefaultAction`

##### stopPropagation()

```ts
stopPropagation(): void;
```

Defined in: packages/utils/dist/events.d.ts:96

Stops propagation to remaining event handlers.
Handlers registered after the current one will not execute.

###### Returns

`void`

###### Inherited from

`DataOutputEvent.stopPropagation`

## Other

### DiffCheckEventData

Defined in: packages/types/dist/event.d.ts:57

Data payload for diff check events.
Emitted before and after checking schema differences.

#### Remarks

Invariant between the optional fields: `schema` and `outputDir` are set on
the **before**-check event, while `schemaHasChanges` and `changes` are set
on the **after**-check event. The two groups are never populated together,
and within the after-check group `changes` is only meaningful when
`schemaHasChanges` is `true` (a diff module may also omit `changes`
entirely when it does not export `getSchemaChanges`). The fields stay
independent optionals rather than a discriminated union so that hooks
written against either emission phase keep a single event type; consumers
must respect the invariant above.

#### Properties

##### changes?

```ts
changes?: SchemaChange[];
```

Defined in: packages/types/dist/event.d.ts:72

The changes reported by the diff module's optional `getSchemaChanges`
export (after check), when the module provides them.

##### outputDir?

```ts
outputDir?: string;
```

Defined in: packages/types/dist/event.d.ts:61

The output directory for generated documentation (before check)

##### schema?

```ts
schema?: unknown;
```

Defined in: packages/types/dist/event.d.ts:59

The GraphQL schema being checked (before check)

##### ~~schemaHasChanges?~~

```ts
schemaHasChanges?: boolean;
```

Defined in: packages/types/dist/event.d.ts:67

Whether the schema has changes since the last reference (after check)

###### Deprecated

Use the event's mutable `output` decision instead.

##### skipChangelogOnVeto?

```ts
skipChangelogOnVeto?: boolean;
```

Defined in: packages/types/dist/event.d.ts:86

Whether the changelog page respects a hook veto (after check).

Defaults to `false`: the changelog page is always generated, even when
an `afterCheckDiffHook` handler vetoes generation by setting
`event.output = false` (only type page generation is skipped). A hook
handler may set `event.data.skipChangelogOnVeto = true` to make the
changelog page respect the veto as well, skipping both the changelog
page and the type pages.

Only meaningful on the **after**-check event, alongside a hook veto;
it has no effect on a plain "no changes" diff skip.
