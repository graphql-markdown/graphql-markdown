# cli

This module provides the CLI functionality for generating documentation from GraphQL schemas.
It exports utilities to run the documentation generator both programmatically and via CLI.

## See

[GraphQL Markdown Documentation](https://graphql-markdown.dev)

## Interfaces

### WatchRunInfo

Defined in: core/dist/watch/session.d.ts:4

Outcome of one run, handed to `onAfterRun`.

#### Properties

##### error?

```ts
error?: unknown;
```

Defined in: core/dist/watch/session.d.ts:18

Error that made the run fail; the previous output is kept.

##### outputDir?

```ts
outputDir?: string;
```

Defined in: core/dist/watch/session.d.ts:16

Output folder of the run's resolved config; absent when the config failed to build.

##### pages

```ts
pages: number;
```

Defined in: core/dist/watch/session.d.ts:10

Pages generated.

##### reasons

```ts
reasons: string[];
```

Defined in: core/dist/watch/session.d.ts:6

What triggered the run (`initial`, `poll`, or changed file paths).

##### removed

```ts
removed: number;
```

Defined in: core/dist/watch/session.d.ts:14

Stale files removed from the output.

##### skipped

```ts
skipped: boolean;
```

Defined in: core/dist/watch/session.d.ts:8

The run found nothing to regenerate.

##### written

```ts
written: number;
```

Defined in: core/dist/watch/session.d.ts:12

Files written to the output.

## Type Aliases

### GraphQLMarkdownCliType

```ts
type GraphQLMarkdownCliType = Command;
```

Defined in: cli/src/index.ts:98

Type representing the GraphQL Markdown CLI.

#### See

[GraphQL Markdown Documentation](https://graphql-markdown.dev)

## Functions

### getGraphQLMarkdownCli()

```ts
function getGraphQLMarkdownCli(
  options,
  loggerModule?,
  customFormatter?,
  context?,
): Command;
```

Defined in: cli/src/index.ts:219

Configures and returns the GraphQL Markdown CLI.

#### Parameters

##### options

`ConfigOptions`

Options for configuring the GraphQL Markdown CLI.

##### loggerModule?

`string`

Optional logger module to use.

##### customFormatter?

`string`

Optional formatter package name used as the fallback when no CLI
flag or configuration sets a formatter. When provided, registers the `--formatter` flag.

##### context?

[`RunContext`](watch.md#runcontext)

Optional internal context (telemetry trigger).

#### Returns

`Command`

The configured CLI instance.

#### Example

```typescript
const cli = getGraphQLMarkdownCli(
  { id: "custom" },
  "custom-logger",
  "@graphql-markdown/formatters/docusaurus",
);
await cli.parseAsync(process.argv);
```

---

### runGraphQLMarkdown()

```ts
function runGraphQLMarkdown(
  options,
  cliOptions?,
  loggerModule?,
  context?,
): Promise<
  Omit<
    ConfigOptions,
    | "homepage"
    | "diffMethod"
    | "groupByDirective"
    | "linkRoot"
    | "pretty"
    | "rootPath"
  > &
    Required<
      Pick<
        ConfigOptions,
        | "docOptions"
        | "metatags"
        | "onlyDocDirective"
        | "printTypeOptions"
        | "skipDocDirective"
      > &
        object
    > &
    object
>;
```

Defined in: cli/src/index.ts:124

Runs the GraphQL Markdown CLI to generate documentation from a GraphQL schema.

Passing `cliOptions.config` (or `printConfig`) prints the configuration instead of generating
the documentation. `config` is deprecated: use `printConfig`.

#### Parameters

##### options

`ConfigOptions`

Options for configuring the GraphQL Markdown CLI.

##### cliOptions?

`CliOptions`

Optional command-line options passed to the CLI.

##### loggerModule?

`string`

Optional logger module to use.

##### context?

[`RunContext`](watch.md#runcontext)

Optional internal context (telemetry trigger, entry-point defaults).

#### Returns

`Promise`&lt;`Omit`&lt;`ConfigOptions`,
\| `"homepage"`
\| `"diffMethod"`
\| `"groupByDirective"`
\| `"linkRoot"`
\| `"pretty"`
\| `"rootPath"`&gt; & `Required`&lt;`Pick`&lt;`ConfigOptions`,
\| `"docOptions"`
\| `"metatags"`
\| `"onlyDocDirective"`
\| `"printTypeOptions"`
\| `"skipDocDirective"`&gt; & `object`&gt; & `object`&gt;

The resolved configuration the documentation was generated with.

#### Example

```typescript
await runGraphQLMarkdown(
  { id: "custom" },
  { schema: "./schema.graphql", root: "./docs" },
  "custom-logger",
);
```
