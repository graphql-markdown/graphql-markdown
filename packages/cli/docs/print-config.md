# print-config

Printing of the resolved configuration, shared by `graphql-to-doc --print-config`
and `gqlmd config show`.

## Variables

### FORMAT\_FLAG\_DESCRIPTION

```ts
const FORMAT_FLAG_DESCRIPTION: string;
```

Defined in: cli/src/config/print.ts:28

Description of the `--format` flag.

---

### FORMAT\_WITHOUT\_PRINT\_MESSAGE

```ts
const FORMAT_WITHOUT_PRINT_MESSAGE: "--format requires --print-config.";
```

Defined in: cli/src/config/print.ts:33

Error message when `--format` is set without a print flag.

## Functions

### isPrintConfig()

```ts
function isPrintConfig(cliOptions?): boolean;
```

Defined in: cli/src/config/print.ts:75

Checks whether the options ask to print the configuration, through
`--print-config` or the deprecated `--config`.

#### Parameters

##### cliOptions?

`CliOptions`

Options parsed from the command line.

#### Returns

`boolean`

`true` when the configuration must be printed.

---

### parseConfigFormat()

```ts
function parseConfigFormat(value): ConfigFormat;
```

Defined in: cli/src/config/print.ts:43

Parses the value of `--format`.

#### Parameters

##### value

`string`

Raw flag value.

#### Returns

`ConfigFormat`

The value as a ConfigFormat.

#### Throws

When the value is not one of [CONFIG\_FORMATS](config-format.md#config_formats).

---

### printGraphQLMarkdownConfig()

```ts
function printGraphQLMarkdownConfig(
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

Defined in: cli/src/config/print.ts:89

Resolves the configuration and prints it to stdout, without generating the
documentation and without sending telemetry.

#### Parameters

##### options

`ConfigOptions`

Options for configuring the GraphQL Markdown CLI.

##### cliOptions?

`CliOptions`

Command-line options (override flags and `--format`).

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

The resolved configuration.

---

### usesConfigFlag()

```ts
function usesConfigFlag(cliOptions?): boolean;
```

Defined in: cli/src/config/print.ts:64

Reads the deprecated `config` option in one place.

#### Parameters

##### cliOptions?

`CliOptions`

Options parsed from the command line.

#### Returns

`boolean`

`true` when the deprecated `--config` flag is set.
