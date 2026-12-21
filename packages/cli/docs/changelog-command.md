# changelog-command

`changelog update` command: explicitly records a new entry in the changelog
snapshot (the `snapshot` source), meant for local or PR steps — never during
CI builds, so builds stay read-only and reproducible.

The `@graphql-markdown/changelog` package is optional: it is loaded
dynamically, only when the command actually runs, and a missing package is
reported with an install hint. All output goes to stderr so piped stdout
stays clean.

## Interfaces

### ChangelogCommandDeps

Defined in: cli/src/commands/changelog.ts:112

Injectable dependencies of the command, primarily a testing seam. Every
member defaults to the production behavior.

#### Properties

##### cwd?

```ts
cwd?: string;
```

Defined in: cli/src/commands/changelog.ts:123

Working directory resolving relative paths. Defaults to `process.cwd()`.

##### loadChangelogModule?

```ts
loadChangelogModule?: () => Promise<ChangelogModule>;
```

Defined in: cli/src/commands/changelog.ts:114

Loads the optional `@graphql-markdown/changelog` package.

###### Returns

`Promise`&lt;`ChangelogModule`&gt;

##### loadDiffModule?

```ts
loadDiffModule?: (diffConfig, cwd) => Promise<DiffModule>;
```

Defined in: cli/src/commands/changelog.ts:118

Loads the diff module configured in `changelog.diff`.

###### Parameters

###### diffConfig

`DiffMethodConfig`

###### cwd

`string`

###### Returns

`Promise`&lt;`DiffModule`&gt;

##### loadGraphqlModule?

```ts
loadGraphqlModule?: () => Promise<GraphqlModule>;
```

Defined in: cli/src/commands/changelog.ts:116

Loads the `@graphql-markdown/graphql` package used to read the schema.

###### Returns

`Promise`&lt;`GraphqlModule`&gt;

##### write?

```ts
write?: (message) => void;
```

Defined in: cli/src/commands/changelog.ts:125

Writes a user-facing message. Defaults to stderr.

###### Parameters

###### message

`string`

###### Returns

`void`

## Functions

### getChangelogCommand()

```ts
function getChangelogCommand(options, context?, deps?): Command;
```

Defined in: cli/src/commands/changelog.ts:408

Builds the `changelog` command with its nested `update` subcommand.

#### Parameters

##### options

`ConfigOptions`

The project options (id, programmatic configuration).

##### context?

`BuildConfigContext`

Internal context forwarded to `buildConfig` (telemetry trigger).

##### deps?

[`ChangelogCommandDeps`](#changelogcommanddeps)

Injectable dependencies (module loaders, cwd, output), for tests.

#### Returns

`Command`

The configured command.

#### Example

```typescript
program.addCommand(getChangelogCommand({ id: "default" }, { trigger: "cli" }));
// gqlmd changelog update
```

---

### runChangelogUpdate()

```ts
function runChangelogUpdate(options, context?, deps?): Promise<void>;
```

Defined in: cli/src/commands/changelog.ts:311

Runs `changelog update`: resolves the configuration, then records a new
snapshot entry when the changelog uses the snapshot source.

- `changelog.source: "git"` (the default when `changelog` is set): a
  message explains that git entries update automatically during generation.
- `changelog.source: "snapshot"`: a new snapshot entry is recorded.
- No `changelog` configuration: a new entry is recorded only when the
  snapshot directory already exists; otherwise a guidance message is
  printed and the exit code is set to 1.

#### Parameters

##### options

`ConfigOptions`

The project options (id, programmatic configuration).

##### context?

`BuildConfigContext`

Internal context forwarded to `buildConfig` (telemetry trigger).

##### deps?

[`ChangelogCommandDeps`](#changelogcommanddeps) = `{}`

Injectable dependencies (module loaders, cwd, output).

#### Returns

`Promise`&lt;`void`&gt;

#### Throws

Error when the update cannot be performed (missing package,
unreadable configuration or schema, diff module or snapshot failure).
