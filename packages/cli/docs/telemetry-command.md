# telemetry-command

`telemetry` command, with its `enable`, `disable` and `status` subcommands.
All output goes to stderr so piped stdout stays clean.

## Functions

### getTelemetryCommand()

```ts
function getTelemetryCommand(env?): Command;
```

Defined in: cli/src/commands/telemetry.ts:69

Builds the `telemetry` command.

#### Parameters

##### env?

`ProcessEnv` = `process.env`

Environment, injectable for tests.

#### Returns

`Command`
