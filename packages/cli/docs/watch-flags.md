# watch-flags

Parsing and validation of the `--watch*` flags.

## Functions

### assertWatchFlags()

```ts
function assertWatchFlags(cliOptions): void;
```

Defined in: cli/src/watch/flags.ts:37

Checks that the `--watch*` flags are used together correctly.

#### Parameters

##### cliOptions

`CliOptions`

Options parsed from the command line.

#### Returns

`void`

#### Throws

When `--watch-interval` or `--watch-clean` is used without `--watch`,
when `--watch` is combined with `--print-config` or `--config`, or when the interval is too short.

---

### parseWatchInterval()

```ts
function parseWatchInterval(value): number;
```

Defined in: cli/src/watch/flags.ts:20

Parses the value of `--watch-interval`.

#### Parameters

##### value

`string`

Raw flag value, in seconds.

#### Returns

`number`

The interval as a number.

#### Throws

When the value is not a number.
