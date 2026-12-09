# print-config

Printing of the resolved configuration, shared by `graphql-to-doc --print-config`
and `gqlmd config show`.

## Variables

### ANONYMOUS\_FUNCTION\_NAME

```ts
const ANONYMOUS_FUNCTION_NAME: "anonymous";
```

Defined in: [print-config.ts:45](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L45)

Name written in the placeholder of an anonymous function.

---

### CIRCULAR\_PLACEHOLDER

```ts
const CIRCULAR_PLACEHOLDER: "[Circular]";
```

Defined in: [print-config.ts:40](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L40)

Placeholder written in place of a circular reference.

---

### CONFIG\_FORMATS

```ts
const CONFIG_FORMATS: readonly ["inspect", "json", "yaml", "mjs"];
```

Defined in: [print-config.ts:20](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L20)

Output formats accepted by `--format`.

---

### CONFIG\_INDENT

```ts
const CONFIG_INDENT: 2;
```

Defined in: [print-config.ts:35](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L35)

Number of spaces used to indent the JSON and `mjs` output.

---

### DEFAULT\_CONFIG\_FORMAT

```ts
const DEFAULT_CONFIG_FORMAT: ConfigFormat = "inspect";
```

Defined in: [print-config.ts:25](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L25)

Format used when `--format` is not set: the `console.dir` output.

---

### FORMAT\_FLAG\_DESCRIPTION

```ts
const FORMAT_FLAG_DESCRIPTION: string;
```

Defined in: [print-config.ts:30](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L30)

Description of the `--format` flag.

---

### FORMAT\_WITHOUT\_PRINT\_MESSAGE

```ts
const FORMAT_WITHOUT_PRINT_MESSAGE: "--format requires --print-config.";
```

Defined in: [print-config.ts:66](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L66)

Error message when `--format` is set without a print flag.

---

### HEADERS\_KEY\_PATTERN

```ts
const HEADERS_KEY_PATTERN: RegExp;
```

Defined in: [print-config.ts:61](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L61)

Matches the name of a key whose object holds HTTP headers.

---

### SECRET\_KEY\_PATTERN

```ts
const SECRET_KEY_PATTERN: RegExp;
```

Defined in: [print-config.ts:55](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L55)

Matches the names of keys whose values are secrets and must never be printed.

---

### SECRET\_MASK

```ts
const SECRET_MASK: "***";
```

Defined in: [print-config.ts:50](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L50)

Text written in place of a secret value (credentials, tokens, header values).

## Functions

### formatConfig()

```ts
function formatConfig(config, format?): Promise<string>;
```

Defined in: [print-config.ts:228](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L228)

Formats a configuration for printing.

#### Parameters

##### config

`unknown`

Resolved configuration.

##### format?

`ConfigFormat` = `DEFAULT_CONFIG_FORMAT`

Output format.

#### Returns

`Promise`&lt;`string`&gt;

The text to print, without trailing newline for `inspect`.

---

### isPrintConfig()

```ts
function isPrintConfig(cliOptions?): boolean;
```

Defined in: [print-config.ts:92](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L92)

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

### maskSecrets()

```ts
function maskSecrets(value): unknown;
```

Defined in: [print-config.ts:211](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L211)

Deep copy of a value in which secrets are masked: every string has its URL
credentials, query values and fragments masked, values under a key matching
[SECRET\_KEY\_PATTERN](#secret_key_pattern) are replaced by [SECRET\_MASK](#secret_mask), and every
header value under a `headers` key is replaced by [SECRET\_MASK](#secret_mask).
Functions are kept as-is and cycles become [CIRCULAR\_PLACEHOLDER](#circular_placeholder).

#### Parameters

##### value

`unknown`

Value to copy.

#### Returns

`unknown`

The copy with secrets masked.

---

### parseConfigFormat()

```ts
function parseConfigFormat(value): ConfigFormat;
```

Defined in: [print-config.ts:76](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L76)

Parses the value of `--format`.

#### Parameters

##### value

`string`

Raw flag value.

#### Returns

`ConfigFormat`

The value as a ConfigFormat.

#### Throws

When the value is not one of [CONFIG\_FORMATS](#config_formats).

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
    "groupByDirective" | "homepage" | "linkRoot" | "pretty" | "rootPath"
  > &
    Required<
      Pick<
        ConfigOptions,
        | "diffMethod"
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

Defined in: [print-config.ts:255](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L255)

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

`Promise`&lt;`Omit`&lt;`ConfigOptions`, `"groupByDirective"` \| `"homepage"` \| `"linkRoot"` \| `"pretty"` \| `"rootPath"`&gt; & `Required`&lt;`Pick`&lt;`ConfigOptions`,
\| `"diffMethod"`
\| `"docOptions"`
\| `"metatags"`
\| `"onlyDocDirective"`
\| `"printTypeOptions"`
\| `"skipDocDirective"`&gt; & `object`&gt; & `object`&gt;

The resolved configuration.

---

### toSerializable()

```ts
function toSerializable(value): unknown;
```

Defined in: [print-config.ts:155](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/cli/src/print-config.ts#L155)

Deep copy of a value that can be serialized: functions become
`"[Function <name>]"` and circular references `"[Circular]"`.

#### Parameters

##### value

`unknown`

Value to copy.

#### Returns

`unknown`

The serializable copy.
