# changelog/loader

Loader for the optional `@graphql-markdown/changelog` package, shared by the
config build (which asks it to validate the `changelog` option) and by the
changelog page generation.

## Functions

### loadChangelogModule()

```ts
function loadChangelogModule(quiet?): Promise<ChangelogModule | undefined>;
```

Defined in: packages/core/src/changelog/loader.ts:27

**`Internal`**

Asynchronously loads the optional `@graphql-markdown/changelog` module.

#### Parameters

##### quiet?

`boolean` = `false`

Skip the "not installed" warning (the config build probes for
the package; the warning is logged once, when the page is generated)

#### Returns

`Promise`&lt;`ChangelogModule` \| `undefined`&gt;

A promise that resolves to the imported module, or undefined when
the package is not installed (logs a warning unless `quiet`).
