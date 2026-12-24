# watch/schema-hash

Schema hash used to decide whether a watch run has anything to regenerate.

The hash comes from the configured diff module when it exports
`getSchemaHash` (SDL with applied directives, definition order kept: the
same hash as the diff reference). Without such a module, it falls back to a
hash of the printed SDL.

## Type Aliases

### SchemaHasher

```ts
type SchemaHasher = (schema) => string;
```

Defined in: packages/core/src/watch/schema-hash.ts:27

#### Parameters

##### schema

`GraphQLSchema`

#### Returns

`string`

## Functions

### resolveSchemaHasher()

```ts
function resolveSchemaHasher(diffMethod?, options?): Promise<SchemaHasher>;
```

Defined in: packages/core/src/watch/schema-hash.ts:85

Resolves the schema hash function from the configured diff module.

When `diffMethod` is a DiffMethodConfig whose module exports
`getSchemaHash`, that function is used. Otherwise — no diff module
configured, module not loadable, or no `getSchemaHash` export — falls back
to a hash of the printed SDL and warns that directive-only changes are not
detected.

#### Parameters

##### diffMethod?

`Maybe`&lt;`string` \| `DiffMethodConfig`&gt;

The resolved `diffMethod` option.

##### options?

`DiffOptions`

The core diff options (`isDefaultTmpDir`), passed to
`loadDiffModule` so the module validation cache key matches the one
`checkSchemaChanges` later uses: `validateOptions` runs once, not twice (L7).

#### Returns

`Promise`&lt;[`SchemaHasher`](#schemahasher)&gt;

A function hashing a schema into a hex digest.
