# watch/schema-hash

Schema hash used to decide whether a watch run has anything to regenerate.

## Type Aliases

### SchemaHasher

```ts
type SchemaHasher = (schema) => string;
```

Defined in: [packages/core/src/watch/schema-hash.ts:18](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/schema-hash.ts#L18)

#### Parameters

##### schema

`GraphQLSchema`

#### Returns

`string`

## Functions

### resolveSchemaHasher()

```ts
function resolveSchemaHasher(): Promise<SchemaHasher>;
```

Defined in: [packages/core/src/watch/schema-hash.ts:52](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/schema-hash.ts#L52)

Resolves the schema hash function.

Uses `getSchemaHash` from the optional `@graphql-markdown/diff` package (SDL
with applied directives, definition order kept: the same hash as the diff
reference). Without it, falls back to a hash of the printed SDL and warns
that directive-only changes are not detected.

#### Returns

`Promise`&lt;[`SchemaHasher`](#schemahasher)&gt;

A function hashing a schema into a hex digest.
