# changelog/loader

Loader for the optional `@graphql-markdown/changelog` package, shared by the
config build (which asks it to validate the `changelog` option) and by the
changelog page generation.

## Interfaces

### ChangelogEntryLike

Defined in: packages/core/src/changelog/loader.ts:66

Structural view of a changelog entry, as returned by `generateChangelog`.

#### Properties

##### changes

```ts
changes: SchemaChange[];
```

Defined in: packages/core/src/changelog/loader.ts:70

##### date

```ts
date: string;
```

Defined in: packages/core/src/changelog/loader.ts:68

##### label?

```ts
label?: string;
```

Defined in: packages/core/src/changelog/loader.ts:69

##### ref

```ts
ref: string;
```

Defined in: packages/core/src/changelog/loader.ts:67

---

### ChangelogModule

Defined in: packages/core/src/changelog/loader.ts:37

The optional `@graphql-markdown/changelog` package, loaded dynamically.
Only the exports core consumes are typed here; the package is an optional
peer dependency, so it is imported at runtime only when `changelog` is set.

#### Properties

##### generateChangelog

```ts
generateChangelog: (
  config,
  schema,
  schemaLocation,
  tmpDir,
  diffModule?,
  runtime?,
) => Promise<ChangelogEntryLike[]>;
```

Defined in: packages/core/src/changelog/loader.ts:42

###### Parameters

###### config

`ChangelogConfig`

###### schema

`GraphQLSchema`

###### schemaLocation

`unknown`

###### tmpDir

`string`

###### diffModule?

[`ChangelogDiffModule`](#changelogdiffmodule) \| `null`

###### runtime?

###### cwd?

`string`

###### instanceId?

`string`

###### isDefaultTmpDir?

`boolean`

###### maxEntries?

`number`

###### trusted?

`boolean`

###### Returns

`Promise`&lt;[`ChangelogEntryLike`](#changelogentrylike)[]&gt;

##### parseChangelogConfig

```ts
parseChangelogConfig: (changelog, parseDiff) => ChangelogConfig | undefined;
```

Defined in: packages/core/src/changelog/loader.ts:38

###### Parameters

###### changelog

`unknown`

###### parseDiff

(`rawDiff`) => `DiffMethodConfig` \| `undefined`

###### Returns

`ChangelogConfig` \| `undefined`

##### renderChangelogPage

```ts
renderChangelogPage: (entries, options?) => string;
```

Defined in: packages/core/src/changelog/loader.ts:56

###### Parameters

###### entries

[`ChangelogEntryLike`](#changelogentrylike)[]

###### options?

###### formatter?

`Partial`&lt;`Formatter`&gt;

###### frontMatter?

`FrontMatterOptions` \| `null`

###### Returns

`string`

## Type Aliases

### ChangelogDiffModule

```ts
type ChangelogDiffModule = Pick<DiffModule, "compareSchemas">;
```

Defined in: packages/core/src/changelog/loader.ts:30

The diff module contract as consumed by the changelog package: only
`compareSchemas`, which the changelog reads to compare schema revisions
(falling back to the plain `@graphql-markdown/diff` comparison when the
module is absent or has none). Unlike the generation skip decision, the
changelog never calls `checkSchemaChanges`, so a module exporting only
`compareSchemas` is valid for the changelog.

## Functions

### loadChangelogModule()

```ts
function loadChangelogModule(quiet?): Promise<ChangelogModule | undefined>;
```

Defined in: packages/core/src/changelog/loader.ts:86

**`Internal`**

Asynchronously loads the optional `@graphql-markdown/changelog` module.

#### Parameters

##### quiet?

`boolean` = `false`

Skip the "not installed" warning (the config build probes for
the package; the warning is logged once, when the page is generated)

#### Returns

`Promise`&lt;[`ChangelogModule`](#changelogmodule) \| `undefined`&gt;

A promise that resolves to the imported module, or undefined when
the package is not installed (logs a warning unless `quiet`).
