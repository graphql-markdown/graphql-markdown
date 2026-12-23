# diff

Diff utilities for detecting schema changes between builds.

Diffing is delegated to a pluggable diff module, configured through the
`diffMethod` option (DiffMethodConfig). Core loads the configured
module lazily on the first diff check and detects its optional exports
(`updateSchemaReference`, `validateOptions`, `getSchemaChanges`) at runtime.
There is no default module: a module that cannot be loaded is an error.

## Schema

### SchemaChangeCheck

Defined in: packages/core/src/diff/index.ts:105

Result of a schema change check against the configured diff module.

#### Properties

##### changed

```ts
changed: boolean;
```

Defined in: packages/core/src/diff/index.ts:107

`true` when the schema changed since the stored reference.

##### changes?

```ts
changes?: SchemaChange[];
```

Defined in: packages/core/src/diff/index.ts:112

The changes reported by the diff module's optional `getSchemaChanges`
export, when available.

##### module?

```ts
module?: DiffModule;
```

Defined in: packages/core/src/diff/index.ts:118

The loaded diff module, so callers can detect optional capabilities
(e.g. `typeof mod.updateSchemaReference === "function"`). Absent when no
module was loaded.

---

### checkSchemaChanges()

```ts
function checkSchemaChanges(
  schema,
  tmpDir,
  config,
  options?,
): Promise<SchemaChangeCheck>;
```

Defined in: packages/core/src/diff/index.ts:283

Determines if there are changes in the GraphQL schema by using the
configured diff module.

The module is loaded lazily on the first check. A module that cannot be
loaded throws (there is no silent fallback).

When the module exports `getSchemaChanges`, it is called first: a
non-undefined result (a change list) lets the boolean be derived directly
(non-empty means changed), avoiding a second diff run. An `undefined`
result is ambiguous (no reference yet, unloadable reference, or a method
that produces no change list such as `SCHEMA-HASH`), so the boolean falls
back to `checkSchemaChanges` in that case.

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema to check for changes.

##### tmpDir

`string`

The temporary directory to store intermediate files during the diff process.

##### config

`DiffMethodConfig`

The diff method configuration (module, method, options).

##### options?

`DiffOptions`

Diff options; `isDefaultTmpDir` tells the diff module `tmpDir` is the default folder, which it then checks. Older diff versions ignore it.

#### Returns

`Promise`&lt;[`SchemaChangeCheck`](#schemachangecheck)&gt;

A promise that resolves to the check result: whether changes were
detected, the reported changes when available, and the loaded module.

#### Example

```typescript
import { checkSchemaChanges } from "./index.ts";
import { buildSchema } from "graphql";

const schema = buildSchema(`
  type Query {
    hello: String
  }
`);

const result = await checkSchemaChanges(schema, "/tmp", {
  module: "@graphql-markdown/diff",
  method: "SCHEMA-DIFF",
});
console.log(result.changed); // true or false
```

#### Throws

Error when the configured module cannot be loaded or is invalid.

#### See

- DiffMethodConfig for the configuration shape
- DiffModule for the contract implemented by diff modules

---

### ~~hasChanges()~~

```ts
function hasChanges(
  schema,
  tmpDir,
  diffMethod,
  diffModule?,
  options?,
): Promise<boolean>;
```

Defined in: packages/core/src/diff/index.ts:389

Determines if there are changes in the GraphQL schema.

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema to check for changes.

##### tmpDir

`string`

The folder where the schema reference is stored.

##### diffMethod

`Maybe`&lt;`string`&gt;

The name of the diff method.

##### diffModule?

`Maybe`&lt;`string`&gt; = `LEGACY_DIFF_MODULE`

The diff module to load.

##### options?

`DiffOptions`

Diff options passed to the diff module.

#### Returns

`Promise`&lt;`boolean`&gt;

`true` if the schema changed, or if it cannot be compared: the diff
method or module is not a string, or the module fails (with a warning).

#### Deprecated

Use [checkSchemaChanges](#checkschemachanges).

---

### loadDiffModule()

```ts
function loadDiffModule(config, options?): Promise<DiffModule>;
```

Defined in: packages/core/src/diff/index.ts:160

Loads the configured diff module, lazily and once per module specifier.

The module must export a `checkSchemaChanges` function. When it exports
`validateOptions`, that function is called before the first comparison of
each (module, method, options) combination.

#### Parameters

##### config

`DiffMethodConfig`

The diff method configuration naming the module to load.

##### options?

`DiffOptions`

#### Returns

`Promise`&lt;`DiffModule`&gt;

The loaded module, typed against the DiffModule contract.

#### Throws

Error when the module cannot be loaded or does not honor the contract.

---

### refreshSchemaReference()

```ts
function refreshSchemaReference(
  schema,
  tmpDir,
  config,
  options?,
): Promise<void>;
```

Defined in: packages/core/src/diff/index.ts:346

Refreshes the stored schema reference after a successful generation, so that
later runs compare against the latest schema instead of the first one.

Does nothing when the diff module does not export `updateSchemaReference`.
Errors are logged as warnings: a reference that fails to refresh only means
the next run regenerates again, it must not fail a successful generation.

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema that was just documented.

##### tmpDir

`string`

The temporary directory where the schema reference is stored.

##### config

`DiffMethodConfig`

The diff method configuration (module, method, options).

##### options?

`DiffOptions`

Diff options; `isDefaultTmpDir` tells the diff module `tmpDir` is the default folder.

#### Returns

`Promise`&lt;`void`&gt;

A promise that resolves once the reference is refreshed or skipped.

#### See

DiffModule for the contract implemented by diff modules

---

### ~~updateSchemaReference()~~

```ts
function updateSchemaReference(
  schema,
  tmpDir,
  diffMethod,
  diffModule?,
  options?,
): Promise<void>;
```

Defined in: packages/core/src/diff/index.ts:429

Refreshes the stored schema reference. Does nothing when the diff method or
module is not a string.

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema that was just documented.

##### tmpDir

`string`

The folder where the schema reference is stored.

##### diffMethod

`Maybe`&lt;`string`&gt;

The name of the diff method.

##### diffModule?

`Maybe`&lt;`string`&gt; = `LEGACY_DIFF_MODULE`

The diff module to load.

##### options?

`DiffOptions`

Diff options passed to the diff module.

#### Returns

`Promise`&lt;`void`&gt;

#### Deprecated

Use [refreshSchemaReference](#refreshschemareference).
