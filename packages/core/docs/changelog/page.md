# changelog/page

Changelog page generation: loads the optional `@graphql-markdown/changelog`
package, builds the entries, renders the page and hands it to the caller's
writer. Core only wires this into the generation run.

## Variables

### CHANGELOG\_PAGE\_NAME

```ts
const CHANGELOG_PAGE_NAME: "changelog" = "changelog";
```

Defined in: packages/core/src/changelog/page.ts:29

Output file name of the generated changelog page (without extension).

## Functions

### generateChangelogPage()

```ts
function generateChangelogPage(options): Promise<boolean>;
```

Defined in: packages/core/src/changelog/page.ts:146

**`Internal`**

Generates the changelog page and writes it to the output directory.

The changelog package is an optional peer dependency: when it is not
installed, or when any step fails, a warning is logged and the generation
continues without the changelog page. A changelog failure must never fail
the documentation generation itself.

The page carries front matter (title, sidebar_label) formatted through the
active formatter — like type pages, skipped when front matter is disabled
or the formatter cannot format it — and is written through the
caller-supplied `writePage`, which routes it through the shared write
pipeline (prettify, `transformRenderedPage` hook, adapter write).

#### Parameters

##### options

`GenerateChangelogPageOptions`

The changelog page options

#### Returns

`Promise`&lt;`boolean`&gt;

`true` when the page was written, `false` when it was not

---

### loadChangelogDiffModule()

```ts
function loadChangelogDiffModule(config): Promise<ChangelogDiffModule>;
```

Defined in: packages/core/src/changelog/page.ts:48

**`Internal`**

Loads the diff module configured for the changelog (`changelog.diff`).

This is a deliberately lighter loader than the `loadDiffModule` of
`./diff.ts`: the changelog only consumes the module's `compareSchemas`
export to compare schema revisions, so that is the only export required
here. The generation skip decision needs `checkSchemaChanges`, but the
changelog has its own notion of change (git history) and never calls it —
a module exporting only `compareSchemas` is valid for the changelog and
must not be rejected.

#### Parameters

##### config

`DiffMethodConfig`

The diff method configuration naming the module to load.

#### Returns

`Promise`&lt;[`ChangelogDiffModule`](loader.md#changelogdiffmodule)&gt;

The loaded module, typed against the [ChangelogDiffModule](loader.md#changelogdiffmodule) contract.

#### Throws

Error when the module cannot be loaded or does not export `compareSchemas`.
