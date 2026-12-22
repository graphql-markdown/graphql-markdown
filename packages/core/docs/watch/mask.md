# watch/mask

Masking of credentials in schema pointers, for logs.

## Functions

### maskPointer()

```ts
function maskPointer(pointer): string;
```

Defined in: packages/core/src/watch/mask.ts:22

Masks the credentials of a schema pointer: URL user info, every query
value and the fragment (tokens often travel there). Other pointers are returned untouched.

#### Parameters

##### pointer

`string`

Schema pointer as written in the configuration.

#### Returns

`string`

The pointer that is safe to print.

---

### maskUrlsInText()

```ts
function maskUrlsInText(text): string;
```

Defined in: packages/core/src/watch/mask.ts:67

Masks every URL found in a text, such as a loader error message.

#### Parameters

##### text

`string`

Text that may contain URLs with credentials.

#### Returns

`string`

The text with each URL masked, the rest left unchanged.
