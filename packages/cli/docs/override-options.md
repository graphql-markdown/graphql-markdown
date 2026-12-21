# override-options

Override flags shared by `graphql-to-doc` and `gqlmd config show`.

## Functions

### addOverrideOptions()

```ts
function addOverrideOptions<T>(command): T;
```

Defined in: cli/src/config/override-options.ts:63

Adds the flags that override the configuration to a command.

#### Type Parameters

##### T

`T` _extends_ `Command`

#### Parameters

##### command

`T`

Command to add the flags to.

#### Returns

`T`

The same command.
