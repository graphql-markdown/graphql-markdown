# config/validation

Shared configuration validation helpers.

## Functions

### resolveObjectDiffMethod()

```ts
function resolveObjectDiffMethod(diff, trusted, option): DiffMethodConfig;
```

Defined in: packages/core/src/config/validation.ts:156

**`Internal`**

Validates the object form of a diff method config.

#### Parameters

##### diff

`string` \| `DiffMethodConfig`

The diff method value (untrusted: any type at runtime).

##### trusted

`boolean`

Whether the value comes from a trusted source; untrusted
sources get the strict module specifier check.

##### option

`string`

The configuration option name used in error messages.

#### Returns

`DiffMethodConfig`

The validated object form.

#### Throws

TypeError or Error if the object form is malformed.

---

### validateModuleSpecifier()

```ts
function validateModuleSpecifier(specifier, option): void;
```

Defined in: packages/core/src/config/validation.ts:56

Validates a user-configured module specifier at the config parsing
boundary, before it can reach `import()`.

Only two forms are allowed: a bare package name matching
BARE\_MODULE\_SPECIFIER (e.g. `@graphql-markdown/diff`), and a path
relative to the current working directory starting with `./`. URL schemes
(`data:`, `http:`, `https:`, `file:`, `node:`, …), absolute paths and `..`
path traversal (also percent-encoded, or hidden behind a package name) are
rejected: a configuration file — which may be a plain data file such as
`.graphqlrc.yml` rather than code — must not be able to make `import()`
fetch a remote module, execute inline code, or load a file outside the
project and its installed packages. A `./x.js` path or an installed
package may still run repo-local code: that is the same trust level as the
repository itself, and is not blocked here.

Trusted sources (CLI flags, JS config files) use the permissive
[validateModuleSpecifierScheme](../config.md#validatemodulespecifierscheme) instead.

#### Parameters

##### specifier

`string`

The module specifier to validate.

##### option

`string`

The configuration option the specifier comes from, used in
the error message (e.g. `diffMethod.module`, `formatter`, `loaders`).

#### Returns

`void`

#### Throws

Error when the specifier uses a URL scheme, an absolute path, `..`
traversal, is not a valid package name, or contains leading/trailing
whitespace or control characters.
