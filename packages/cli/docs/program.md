# program

Builds and runs the `gqlmd` command-line program.

## Variables

### EXTENSION\_NAME

```ts
const EXTENSION_NAME: "graphql-markdown";
```

Defined in: cli/src/program.ts:23

Name of the GraphQL Markdown extension for graphql-config

## Functions

### run()

```ts
function run(argv): Promise<void>;
```

Defined in: cli/src/program.ts:120

Runs the CLI. Errors are printed without stack trace and set exit code 1.

#### Parameters

##### argv

`string`[]

#### Returns

`Promise`&lt;`void`&gt;
