# generator

Core generator functionality for GraphQL Markdown documentation.

This module contains the main functionality for generating markdown documentation
from GraphQL schemas. It handles schema loading, processing, and markdown generation
through appropriate printers and renderers.

## Interfaces

### GenerationOutcome

Defined in: [packages/core/src/generator.ts:381](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L381)

Facts about a generation run, collected for telemetry and returned to the caller.

#### Properties

##### noSchema

```ts
noSchema: boolean;
```

Defined in: [packages/core/src/generator.ts:385](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L385)

`true` when the schema could not be loaded.

##### pages

```ts
pages: number;
```

Defined in: [packages/core/src/generator.ts:383](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L383)

Number of pages generated.

##### postError?

```ts
postError?: unknown;
```

Defined in: [packages/core/src/generator.ts:387](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L387)

First post-processing error reported by a render hook, if any.

##### skipped

```ts
skipped: boolean;
```

Defined in: [packages/core/src/generator.ts:389](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L389)

`true` when generation was skipped because the schema is unchanged and the output already exists.

## Functions

### checkSchemaDifferences()

```ts
function checkSchemaDifferences(
  schema,
  schemaLocation,
  diffMethod,
  tmpDir,
  isDefaultTmpDir?,
): Promise<boolean>;
```

Defined in: [packages/core/src/generator.ts:291](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L291)

Checks if there are differences in the GraphQL schema compared to a previous version.

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema to check for differences.

##### schemaLocation

`SchemaLocation`

The location/path of the schema file for logging purposes.

##### diffMethod

`Maybe`&lt;`TypeDiffMethod`&gt;

The method to use for detecting differences. If set to `NONE`, changes detection is skipped.

##### tmpDir

`string`

The temporary directory path used for storing and comparing schema versions.

##### isDefaultTmpDir?

`boolean` = `false`

Whether `tmpDir` is the default folder, which the diff module then checks.

#### Returns

`Promise`&lt;`boolean`&gt;

A promise that resolves to `true` if changes are detected or if diff method is `NONE`,
or `false` if no changes are detected.

#### Remarks

When no changes are detected, a log message is generated indicating that the schema is unchanged.

---

### generateDocFromSchema()

```ts
function generateDocFromSchema(options): Promise<GenerationOutcome>;
```

Defined in: [packages/core/src/generator.ts:697](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L697)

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

Defined in: [packages/core/src/generator.ts:189](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L189)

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

Defined in: [packages/core/src/generator.ts:152](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L152)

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

### loadGraphqlSchema()

```ts
function loadGraphqlSchema(
  schemaLocation,
  loadersList,
): Promise<Maybe<GraphQLSchema>>;
```

Defined in: [packages/core/src/generator.ts:258](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L258)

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

---

### loadMDXModule()

```ts
function loadMDXModule(formatter): Promise<unknown>;
```

Defined in: [packages/core/src/generator.ts:105](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L105)

**`Internal`**

Asynchronously loads an MDX module dynamically.

#### Parameters

##### formatter

`Maybe`&lt;`string` \| `PackageName`&gt;

The formatter package name or path to import. Can be null or undefined.
A relative path is resolved from the current working directory.

#### Returns

`Promise`&lt;`unknown`&gt;

A promise that resolves to the imported module, or undefined if:

- The formatter parameter is null or undefined
- An error occurs during import (logs a warning and returns undefined)

---

### resolveSkipAndOnlyDirectives()

```ts
function resolveSkipAndOnlyDirectives(
  onlyDocDirective,
  skipDocDirective,
  schema,
): GraphQLDirective[][];
```

Defined in: [packages/core/src/generator.ts:327](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/generator.ts#L327)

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
