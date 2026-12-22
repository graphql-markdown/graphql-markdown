# config-command

The `gqlmd config` command.

## Functions

### getConfigCommand()

```ts
function getConfigCommand(projects, loaded?): Command;
```

Defined in: cli/src/commands/config.ts:52

Builds the `config` command, with its `show` subcommand.

#### Parameters

##### projects

`string`[]

Project ids declared in the GraphQL Config file.

##### loaded?

`boolean` = `true`

`false` when the GraphQL Config file could not be loaded: the project check
is then skipped so that the real load error is reported.

#### Returns

`Command`

The command to add to the program.
