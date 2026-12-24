# generator

Core generator functionality for GraphQL Markdown documentation.

This module contains the main functionality for generating markdown documentation
from GraphQL schemas. It handles schema loading, processing, and markdown generation
through appropriate printers and renderers.

## Interfaces

### GenerationOutcome

Defined in: packages/core/src/generator.ts:493

Facts about a generation run, collected for telemetry and returned to the caller.

#### Properties

##### noSchema

```ts
noSchema: boolean;
```

Defined in: packages/core/src/generator.ts:497

`true` when the schema could not be loaded.

##### pages

```ts
pages: number;
```

Defined in: packages/core/src/generator.ts:495

Number of pages generated.

##### postError?

```ts
postError?: unknown;
```

Defined in: packages/core/src/generator.ts:499

First post-processing error reported by a render hook, if any.

##### skipped

```ts
skipped: boolean;
```

Defined in: packages/core/src/generator.ts:501

`true` when generation was skipped because the schema is unchanged and the output already exists.

---

### SchemaDifferences

Defined in: packages/core/src/generator.ts:334

Outcome of the schema difference check.

#### Properties

##### changed

```ts
changed: boolean;
```

Defined in: packages/core/src/generator.ts:336

`true` when the documentation should be (re)generated.

##### changes?

```ts
changes?: SchemaChange[];
```

Defined in: packages/core/src/generator.ts:341

The changes reported by the diff module's optional `getSchemaChanges`
export, when the module provides them.

##### diffConfig?

```ts
diffConfig?: DiffMethodConfig;
```

Defined in: packages/core/src/generator.ts:348

The resolved diff configuration, when a check ran against a module.

##### diffModule?

```ts
diffModule?: DiffModule;
```

Defined in: packages/core/src/generator.ts:346

The loaded diff module, when a check ran against one. Used to detect
optional capabilities (e.g. `updateSchemaReference`).

## Functions

### ~~checkSchemaDifferences()~~

```ts
function checkSchemaDifferences(
  schema,
  _schemaLocation,
  diffMethod,
  tmpDir,
  isDefaultTmpDir?,
): Promise<boolean>;
```

Defined in: packages/core/src/generator.ts:412

Tells whether the documentation should be (re)generated.

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema to check for differences.

##### \_schemaLocation

`SchemaLocation`

Unused, kept for the published signature.

##### diffMethod

`Maybe`&lt;`string`&gt;

The diff method name, or `NONE` to skip the check.

##### tmpDir

`string`

The folder where the schema reference is stored.

##### isDefaultTmpDir?

`boolean` = `false`

Whether `tmpDir` is the default folder.

#### Returns

`Promise`&lt;`boolean`&gt;

`true` if the schema changed or cannot be compared.

#### Deprecated

Use [getSchemaDifferences](#getschemadifferences).

---

### generateDocFromSchema()

```ts
function generateDocFromSchema(options): Promise<GenerationOutcome>;
```

Defined in: packages/core/src/generator.ts:1118

Main entry point for generating Markdown documentation from a GraphQL schema.

This function coordinates the entire documentation generation process:

- Loads and validates the schema
- Checks for schema changes if diffing is enabled
- Processes directives and groups
- Initializes printers and renderers
- Generates markdown files

#### Parameters

##### options

`GeneratorOptions`

Complete configuration for the documentation generation

#### Returns

`Promise`&lt;[`GenerationOutcome`](#generationoutcome)&gt;

Promise that resolves with the outcome of the run once documentation is fully generated

---

### getFormatterFromMDXModule()

```ts
function getFormatterFromMDXModule(
  mdxModule,
  meta?,
): Partial<Formatter> | undefined;
```

Defined in: packages/core/src/generator.ts:236

**`Internal`**

Extracts a formatter from an MDX module.

Checks for formatter functions in the following order:

1. A `createMDXFormatter` factory function (for internal/advanced usage)
2. Individual exported formatter functions (e.g., `formatMDXBadge`, `formatMDXAdmonition`)

#### Parameters

##### mdxModule

`unknown`

The loaded MDX module that may contain formatter exports

##### meta?

`MetaInfo`

Optional metadata to pass to the formatter factory

#### Returns

`Partial`&lt;`Formatter`&gt; \| `undefined`

A partial Formatter with the found functions, or undefined if none found

---

### getMDXModuleProperty()

```ts
function getMDXModuleProperty<T>(mdxModule, propertyName): T | undefined;
```

Defined in: packages/core/src/generator.ts:199

**`Internal`**

Gets a property from an MDX module, checking both the module directly and `module.default`.

This handles the differences between ESM and CommonJS module exports when dynamically importing.

#### Type Parameters

##### T

`T`

#### Parameters

##### mdxModule

`unknown`

The loaded MDX module

##### propertyName

`string`

The name of the property to extract

#### Returns

`T` \| `undefined`

The property value if found, otherwise undefined

---

### getSchemaDifferences()

```ts
function getSchemaDifferences(
  schema,
  schemaLocation,
  diffMethod,
  tmpDir,
  isDefaultTmpDir?,
): Promise<SchemaDifferences>;
```

Defined in: packages/core/src/generator.ts:368

Checks if there are differences in the GraphQL schema compared to a previous version.

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema to check for differences.

##### schemaLocation

`SchemaLocation`

The location/path of the schema file for logging purposes.

##### diffMethod

`Maybe`&lt;`string` \| `DiffMethodConfig`&gt;

The method to use for detecting differences: `NONE`/`FORCE` (or an absent value) skip the check and always regenerate, a DiffMethodConfig delegates to the configured diff module. A legacy string form is resolved like the configuration resolves it.

##### tmpDir

`string`

The temporary directory path used for storing and comparing schema versions.

##### isDefaultTmpDir?

`boolean` = `false`

Whether `tmpDir` is the default folder, which the diff module then checks.

#### Returns

`Promise`&lt;[`SchemaDifferences`](#schemadifferences)&gt;

A promise that resolves to the check outcome: whether changes are
detected, the reported changes when the module provides them, and
the loaded module for capability detection.

#### Remarks

When no changes are detected, a log message is generated indicating that the schema is unchanged.

---

### loadGraphqlSchema()

```ts
function loadGraphqlSchema(
  schemaLocation,
  loadersList,
): Promise<Maybe<GraphQLSchema>>;
```

Defined in: packages/core/src/generator.ts:309

**`Internal`**

Loads a GraphQL schema from the specified location using configured document loaders.

#### Parameters

##### schemaLocation

`SchemaLocation`

The location/path of the GraphQL schema to load (e.g., file path, URL, or glob pattern).

##### loadersList

`Maybe`&lt;`LoaderOption`&gt;

Optional loader configuration for customizing how the schema is loaded.

#### Returns

`Promise`&lt;`Maybe`&lt;`GraphQLSchema`&gt;&gt;

A promise that resolves to the loaded GraphQL schema, or undefined when
the loaders cannot be initialized. Errors raised while loading the schema are
not caught: they reject the promise.

#### Throws

Error when a loader specifier uses a URL scheme. Absolute paths
remain allowed for programmatic use; the config parsing boundary
(buildConfig) rejects them for configuration files.

---

### loadMDXModule()

```ts
function loadMDXModule(formatter): Promise<unknown>;
```

Defined in: packages/core/src/generator.ts:150

**`Internal`**

Asynchronously loads an MDX module dynamically.

#### Parameters

##### formatter

`Maybe`&lt;`string` \| `PackageName`&gt;

The formatter package name or path to import. Can be null or undefined.
A relative path is resolved from the current working directory.

#### Returns

`Promise`&lt;`unknown`&gt;

A promise that resolves to the imported module, or undefined if the
formatter parameter is null or undefined.

#### Throws

Error if the configured formatter module cannot be imported.

#### Throws

Error when the formatter specifier uses a URL scheme: no caller
should make `import()` execute inline or remote code. Absolute paths
remain allowed for programmatic use; the config parsing boundary
(buildConfig) rejects them for configuration files.

---

### resolveSkipAndOnlyDirectives()

```ts
function resolveSkipAndOnlyDirectives(
  onlyDocDirective,
  skipDocDirective,
  schema,
): GraphQLDirective[][];
```

Defined in: packages/core/src/generator.ts:439

Resolves and retrieves GraphQL directive objects from the schema based on their names.

Takes two lists of directive names (for "only" and "skip" documentation directives),
looks them up in the provided GraphQL schema, and returns the resolved directive objects.

#### Parameters

##### onlyDocDirective

`Maybe`&lt;`DirectiveName` \| `DirectiveName`[]&gt;

A directive name or array of directive names for "only" documentation filtering

##### skipDocDirective

`Maybe`&lt;`DirectiveName` \| `DirectiveName`[]&gt;

A directive name or array of directive names for "skip" documentation filtering

##### schema

`GraphQLSchema`

The GraphQL schema to resolve directives from

#### Returns

`GraphQLDirective`[][]

A tuple containing two arrays: the first with resolved "only" directives,
the second with resolved "skip" directives. Only defined directives are included.
