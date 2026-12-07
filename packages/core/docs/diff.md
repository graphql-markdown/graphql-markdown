# diff

Diff utilities for detecting schema changes between builds.

## Schema

### hasChanges()

```ts
function hasChanges(
  schema,
  tmpDir,
  diffMethod,
  diffModule?,
  options?,
): Promise<boolean>;
```

Defined in: [packages/core/src/diff.ts:73](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/diff.ts#L73)

Determines if there are changes in the GraphQL schema by using a specified diff method and module.

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema to check for changes.

##### tmpDir

`string`

The temporary directory to store intermediate files during the diff process.

##### diffMethod

`Maybe`&lt;`DiffMethodName`&gt;

The name of the diff method to use. Must be a string or `null`.

##### diffModule?

`Maybe`&lt;`string`&gt; = `"@graphql-markdown/diff"`

The module to import for performing the diff. Defaults to `@graphql-markdown/diff`.

##### options?

`DiffOptions`

Diff options; `isDefaultTmpDir` tells the diff module `tmpDir` is the default folder, which it then checks. Older diff versions ignore it.

#### Returns

`Promise`&lt;`boolean`&gt;

A promise that resolves to `true` if changes are detected or if the diff method/module is invalid, otherwise `false`.

#### Examples

```typescript
import { hasChanges } from "./diff.ts";
import { buildSchema } from "graphql";

const schema = buildSchema(`
  type Query {
    hello: String
  }
`);

const changesDetected = await hasChanges(schema, "/tmp", "methodName");
console.log(changesDetected); // true or false
```

**Using with a custom diff module**

```typescript
import { hasChanges } from "./diff.ts";

const schema = getMySchema();
const result = await hasChanges(
  schema,
  "/tmp/schema-diff",
  "breaking",
  "./my-custom-diff-module",
);
```

#### Throws

Will log a warning if the specified diff module cannot be found.

#### See

- DiffMethodName for available diff methods
- FunctionCheckSchemaChanges for the signature of the function imported from the diff module

#### Since

1.0.0

---

### updateSchemaReference()

```ts
function updateSchemaReference(
  schema,
  tmpDir,
  diffMethod,
  diffModule?,
  options?,
): Promise<void>;
```

Defined in: [packages/core/src/diff.ts:126](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/diff.ts#L126)

Refreshes the stored schema reference after a successful generation, so that
later runs compare against the latest schema instead of the first one.

Does nothing when the diff method or module is invalid, or when the diff
module does not export `updateSchemaReference` (older versions).

#### Parameters

##### schema

`GraphQLSchema`

The GraphQL schema that was just documented.

##### tmpDir

`string`

The temporary directory where the schema reference is stored.

##### diffMethod

`Maybe`&lt;`DiffMethodName`&gt;

The name of the diff method to use. Must be a string.

##### diffModule?

`Maybe`&lt;`string`&gt; = `"@graphql-markdown/diff"`

The module to import. Defaults to `@graphql-markdown/diff`.

##### options?

`DiffOptions`

Diff options; `isDefaultTmpDir` tells the diff module `tmpDir` is the default folder.

#### Returns

`Promise`&lt;`void`&gt;

A promise that resolves once the reference is refreshed or skipped.

#### See

FunctionUpdateSchemaReference for the signature of the function imported from the diff module
