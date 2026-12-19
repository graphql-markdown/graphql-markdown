# watch/fingerprint

Fingerprint of the configuration values that affect generated output.

## Functions

### fingerprintConfig()

```ts
function fingerprintConfig(config): string;
```

Defined in: [packages/core/src/watch/fingerprint.ts:55](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/watch/fingerprint.ts#L55)

Hashes a configuration into a stable sha256 hex digest.

Keys are sorted, functions are replaced by `"<fn>"` and `undefined` values
are dropped, so equal configurations always give the same digest.

#### Parameters

##### config

`unknown`

Built configuration.

#### Returns

`string`

A hex sha256 digest.
