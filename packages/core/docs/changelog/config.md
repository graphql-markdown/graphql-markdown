# changelog/config

Validation of the `changelog` configuration option.

The option itself (keys, `source`, `labels`, `since`, `file`) is parsed by
the optional `@graphql-markdown/changelog` package. Core only supplies what
the package cannot know: how a `changelog.diff` module is validated, which
depends on core's diff method and trust rules.

## Functions

### getChangelogOption()

```ts
function getChangelogOption(
  changelog,
  trusted?,
): Promise<Maybe<ChangelogConfig>>;
```

Defined in: packages/core/src/changelog/config.ts:67

Resolves the `changelog` option by asking the changelog package to validate
and normalize it.

When the package is not installed the option is ignored as far as
validation goes: it is passed through untouched, and the page generation
logs the "install the package" warning and skips the changelog.

#### Parameters

##### changelog

`Maybe`&lt;`ChangelogConfig`&gt;

The raw `changelog` option

##### trusted?

`boolean` = `false`

Whether the configuration comes from a trusted source

#### Returns

`Promise`&lt;`Maybe`&lt;`ChangelogConfig`&gt;&gt;

The normalized option, or `undefined` when none is set

#### Throws

Error/TypeError when the installed package rejects the option

---

### parseChangelogDiff()

```ts
function parseChangelogDiff(rawDiff, trusted): DiffMethodConfig | undefined;
```

Defined in: packages/core/src/changelog/config.ts:31

Validates `changelog.diff`: a `{ module, method, options? }` object, with the
same module-specifier rules as `diffMethod`.

#### Parameters

##### rawDiff

`unknown`

The raw `changelog.diff` value

##### trusted

`boolean`

Whether the configuration comes from a trusted source

#### Returns

`DiffMethodConfig` \| `undefined`

The validated diff method config, or `undefined` when absent

#### Throws

TypeError when the value is not an object
