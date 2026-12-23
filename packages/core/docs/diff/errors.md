# diff/errors

## Classes

### DiffModuleLoadError

Defined in: packages/core/src/diff/errors.ts:15

**`Internal`**

Error thrown when the configured diff module cannot be imported, as opposed
to a module that loads but does not honor the DiffModule contract.
checkSchemaChanges tells the two apart to preserve the legacy string form's
warn-and-regenerate fallback for its implicit module only, and
`resolveSchemaHasher` classifies the load failure on the error type and the
cause's code rather than on the message (the message always starts with
"Cannot find module", so message matching cannot distinguish "not
installed" from other load failures).

Exported for call sites that classify the failure (e.g. watch/schema-hash);
not part of the public API.

#### Extends

- `Error`

#### Constructors

##### Constructor

```ts
new DiffModuleLoadError(
   module,
   detail,
   options?
): DiffModuleLoadError;
```

Defined in: packages/core/src/diff/errors.ts:16

###### Parameters

###### module

`string`

###### detail

`string`

###### options?

`ErrorOptions`

###### Returns

[`DiffModuleLoadError`](#diffmoduleloaderror)

###### Overrides

`Error.constructor`
