# config-command

The `gqlmd config` command.

## Functions

### getConfigCommand()

```ts
function getConfigCommand(projects): Command;
```

Defined in: [config-command.ts:41](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/config-command.ts#L41)

Builds the `config` command, with its `show` subcommand.

#### Parameters

##### projects

`string`[]

Project ids declared in the GraphQL Config file.

#### Returns

`Command`

The command to add to the program.
