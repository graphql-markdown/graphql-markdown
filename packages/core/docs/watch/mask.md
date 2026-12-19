# watch/mask

Masking of credentials in schema pointers, for logs.

## Functions

### maskPointer()

```ts
function maskPointer(pointer): string;
```

Defined in: [packages/core/src/watch/mask.ts:17](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/mask.ts#L17)

Masks the credentials of a schema pointer: URL user info and every query
value (tokens often travel there). Other pointers are returned untouched.

#### Parameters

##### pointer

`string`

Schema pointer as written in the configuration.

#### Returns

`string`

The pointer that is safe to print.
