# config-format

Formatting and secret masking of the resolved configuration.

## Variables

### CONFIG\_FORMATS

```ts
const CONFIG_FORMATS: readonly ["inspect", "json", "yaml", "mjs"];
```

Defined in: cli/src/config/format.ts:12

Output formats accepted by `--format`.

---

### DEFAULT\_CONFIG\_FORMAT

```ts
const DEFAULT_CONFIG_FORMAT: ConfigFormat = "inspect";
```

Defined in: cli/src/config/format.ts:17

Format used when `--format` is not set: the `console.dir` output.

## Functions

### formatConfig()

```ts
function formatConfig(config, format?): Promise<string>;
```

Defined in: cli/src/config/format.ts:314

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

### maskSecrets()

```ts
function maskSecrets(value): unknown;
```

Defined in: cli/src/config/format.ts:295

Deep copy of a value in which secrets are masked: every string has its URL
credentials, query values and fragments masked, values under a key matching
the secret key pattern are replaced by `"***"`, and every header value under
a `headers` key is replaced by `"***"`. Object keys are URL-masked too.
Functions are kept as-is, cycles become `"[Circular]"`, class instances keep
their prototype, and URL, Date, Map and binary values are converted.

#### Parameters

##### value

`unknown`

Value to copy.

#### Returns

`unknown`

The copy with secrets masked.
