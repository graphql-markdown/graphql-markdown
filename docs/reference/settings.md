---
sidebar_position: 20
description: Complete reference of all GraphQL-Markdown settings, CLI flags, and configuration options with default values and examples.
keywords:
  - GraphQL-Markdown settings
  - CLI options
  - configuration reference
  - plugin options
  - documentation settings
---

import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";

# Settings

Every setting is a plugin option in your config file, and most have a CLI flag that overrides it. For where the config lives, see [configuration](/docs/reference/configuration).

The CLI runs as `npx docusaurus graphql-to-doc` (Docusaurus plugin) or `npx gqlmd graphql-to-doc` (standalone).

The CLI rejects any setting not listed on this page. The error names each unsupported setting and suggests the closest supported one for a likely typo. If you are upgrading from an earlier version, see [Upgrade to 1.44](/docs/guides/upgrade-1-44).

## Module paths

:::caution Configuration files are code-equivalent

Settings such as `loaders`, `formatter` and `diffMethod.module` name modules that are loaded with `import()`. Treat every configuration file as code: only use configuration files you trust, and review changes to them like code changes. To limit what a configuration file can load, module specifiers are restricted based on the source:

- **The Docusaurus plugin options, options passed in code and CLI flags** have fewer restrictions: for example `docusaurus.config.js`, the Nuxt theme's `generate-docs.ts`, and the `--formatter` flag of the Docusaurus command. Absolute paths are allowed, only URL schemes (`data:`, `http:`, `https:`, `file:`, `node:`, …) are rejected.
- **GraphQL Config files** are restricted in every format (`.graphqlrc`, `.graphqlrc.yml`, `graphql.config.js`, `.graphqlrc.ts`, etc.), even when they are JavaScript: module specifiers must be bare package names or `./` relative paths. URL schemes, absolute paths and `..` path traversal are rejected. A GraphQL Config file can still reference repo-local JavaScript (`./x.js`) or an installed package, and that code runs, so review changes to it like code. If a path is rejected, write it as a `./` path from the folder where you run the command. For a module outside that folder, install it as a package and use the package name.

The rule depends on where the setting is written: in a Docusaurus site, an absolute path is allowed in the plugin options but not in a `.graphqlrc` file.

:::

## At a glance

| Option                                  | Type                | Default             | Purpose                                                      |
| :-------------------------------------- | :------------------ | :------------------ | :----------------------------------------------------------- |
| [`schema`](#schema)                     | `string`            | `./schema.graphql`  | Path, URL or introspection result of the schema              |
| [`loaders`](#loaders)                   | `object`            | _none (required)_   | GraphQL schema loaders                                       |
| [`rootPath`](#rootpath)                 | `string`            | `./docs`            | Root folder for the generated documentation                  |
| [`baseURL`](#baseurl)                   | `string`            | `schema`            | Base URL and output folder name under `rootPath`             |
| [`linkRoot`](#linkroot)                 | `string`            | `/`                 | Root path used for type cross-links                          |
| [`docOptions`](#docoptions)             | `object`            | -                   | Index pages, front matter, category sort, header IDs         |
| [`printTypeOptions`](#printtypeoptions) | `object`            | -                   | Hierarchy, deprecated handling, badges, parent prefix        |
| [`groupByDirective`](#groupbydirective) | `string \| object`  | `undefined`         | Group types by a directive: `@directive(field\|=fallback)`   |
| [`homepage`](#homepage)                 | `string` \| `false` | `generated.md`      | Landing page file, `false` to disable                        |
| [`id`](#id)                             | `string`            | `default`           | Identifier of the configuration instance                     |
| [`onlyDocDirective`](#onlydocdirective) | `string[]`          | `[]`                | Include only types with these directives                     |
| [`skipDocDirective`](#skipdocdirective) | `string[]`          | `[]`                | Exclude types with these directives                          |
| [`decorators`](#decorators)             | `object`            | `undefined`         | Render custom content for schema nodes                       |
| [`formatter`](#formatter)               | `string`            | `undefined`         | Package name or path to a formatter module                   |
| [`outputAdapter`](#outputadapter)       | `object`            | local filesystem    | Write pages somewhere other than the filesystem              |
| [`metatags`](#metatags)                 | `object[]`          | `[]`                | Page `<head>` metadata                                       |
| [`pretty`](#pretty)                     | `boolean`           | `false`             | Format generated files with Prettier                         |
| [`force`](#force)                       | `boolean`           | `false`             | Force regeneration of all files                              |
| [`diffMethod`](#diffmethod)             | `string \| object`  | `NONE`              | Change detection: diff module `{ module, method, options? }` |
| [`tmpDir`](#tmpdir)                     | `string`            | _User cache folder_ | Folder for the schema copy, signature and changelog cache    |
| [`telemetry`](#telemetry)               | `boolean`           | _on_                | Anonymous usage telemetry                                    |
| [`changelog`](#changelog)               | `object`            | _off_               | "Schema changes" page from git history or snapshots          |

## CLI flags

Every flag below works with `npx docusaurus graphql-to-doc` (Docusaurus plugin) and `npx gqlmd graphql-to-doc` (standalone CLI), and overrides the matching setting, except `--formatter` (see the note below the table).

| Flag                        | Setting                                                  | Description                                        |
| --------------------------- | -------------------------------------------------------- | -------------------------------------------------- |
| `-s, --schema <path>`       | [`schema`](#schema)                                      | Schema file, URL, or introspection JSON            |
| `-b, --base <baseURL>`      | [`baseURL`](#baseurl)                                    | Base URL and output folder name                    |
| `-r, --root <rootPath>`     | [`rootPath`](#rootpath)                                  | Root output folder                                 |
| `-l, --link <linkRoot>`     | [`linkRoot`](#linkroot)                                  | Root path for cross-links                          |
| `--homepage <file>`         | [`homepage`](#homepage)                                  | Custom homepage file                               |
| `-f, --force`               | [`force`](#force)                                        | Skip diff, always regenerate                       |
| `-d, --diff <method>`       | [`diffMethod`](#diffmethod)                              | Diff method name; object form in config file       |
| `-t, --tmp <dir>`           | [`tmpDir`](#tmpdir)                                      | Temp dir for schema diffing                        |
| `--index`                   | [`docOptions.index`](#docoptions)                        | Generate category index pages                      |
| `--hierarchy <type>`        | [`printTypeOptions.hierarchy`](#printtypeoptions)        | Folder structure: `api`, `entity`, `flat`          |
| `--deprecated <option>`     | [`printTypeOptions.deprecated`](#printtypeoptions)       | `default`, `group`, or `skip`                      |
| `--noParentType`            | [`printTypeOptions.parentTypePrefix`](#printtypeoptions) | Hide parent type prefix on fields                  |
| `--noTypeBadges`            | [`printTypeOptions.typeBadges`](#printtypeoptions)       | Hide type attribute badges                         |
| `--noSectionId`             | [`docOptions.sectionHeaderId`](#docoptions)              | Disable section header IDs for permalinks          |
| `--only <@directive...>`    | [`onlyDocDirective`](#onlydocdirective)                  | Include only types with these directives           |
| `--skip <@directive...>`    | [`skipDocDirective`](#skipdocdirective)                  | Exclude types with these directives                |
| `--groupByDirective <expr>` | [`groupByDirective`](#groupbydirective)                  | Group by directive: `@dir(field\|=fallback)`       |
| `--pretty`                  | [`pretty`](#pretty)                                      | Format output with Prettier                        |
| `--formatter <pkg>`         | [`formatter`](#formatter)                                | Formatter package name or path                     |
| `-w, --watch`               | [`--watch`](#--watch)                                    | Regenerate when the schema changes                 |
| `--watch-interval <sec>`    | [`--watch-interval`](#--watch-interval)                  | Seconds between polls of a remote schema           |
| `--watch-clean`             | [`--watch-clean`](#--watch-clean)                        | Empty the output folder on the first run           |
| `--print-config`            | [`--print-config`](#--print-config)                      | Print resolved config instead of generating        |
| `--format <format>`         | [`--format`](#output-format)                             | Output format of `--print-config` or `config show` |
| `--config`                  | [`--config`](#--config)                                  | Deprecated: use `--print-config` or `config show`  |
| `--no-telemetry`            | [`telemetry`](#telemetry)                                | Disable anonymous usage telemetry                  |

The CLI registers `--formatter` only when it has a default formatter package, as `@graphql-markdown/docusaurus` does. The standalone `gqlmd` command doesn't expose it, so set `formatter` in your configuration file instead.

## Input

Where the schema comes from and how its pages are addressed.

### `schema`

The GraphQL schema location: a path, a glob pattern or a URL. In a GraphQL Config file, it can also be a list (see [configuration](/docs/reference/configuration#configuration-lifecycle)).

| Setting  | CLI flag                | Default            |
| -------- | ----------------------- | ------------------ |
| `schema` | `-s, --schema <schema>` | `./schema.graphql` |

### `loaders`

GraphQL schema loaders to use (see [schema loading](/docs/guides/schema-loading)). There is no default loader: at least one loader matching the schema source is required. The Nuxt theme's `createGenerateDocs` is the exception: it defaults to `@graphql-tools/graphql-file-loader`.

Each loader is a bare package name or a path to a module (for example `./lib/my-loader.mjs`). Relative paths must start with `./` or `../` (`../` is rejected in a GraphQL Config file), and resolve from the current working directory, not from the configuration file's folder. A path without that prefix is read as a package name. Which paths are accepted depends on where the setting is written: see [module paths](#module-paths).

| Setting   | CLI flag        | Default           |
| --------- | --------------- | ----------------- |
| `loaders` | _not supported_ | _none (required)_ |

### `rootPath`

The output root path for the generated documentation, relative to the current workspace.
It works with [`baseURL`](#baseurl). The final path is `rootPath/baseURL`.

| Setting    | CLI flag                | Default  |
| ---------- | ----------------------- | -------- |
| `rootPath` | `-r, --root <rootPath>` | `./docs` |

### `baseURL`

The base URL used by Docusaurus. It is also the folder name under [`rootPath`](#rootpath) for the generated documentation.

| Setting   | CLI flag               | Default  |
| --------- | ---------------------- | -------- |
| `baseURL` | `-b, --base <baseURL>` | `schema` |

### `linkRoot`

The root for links in documentation. It depends on the entry for the schema main page in the Docusaurus sidebar.

| Setting    | CLI flag                | Default |
| ---------- | ----------------------- | ------- |
| `linkRoot` | `-l, --link <linkRoot>` | `/`     |

## Output structure

How generated pages are organized, named and linked.

### `docOptions`

Use these options to tweak some of the static documentation generator features:

- `categorySort`: control how categories are sorted in the sidebar. Can be `"natural"` for alphabetical sorting or a custom compare function. When enabled, folder names are automatically prefixed with zero-padded order numbers (e.g., `01-objects`, `02-queries`). When not set, the order depends on document generator folders sorting and no prefixes are added.
- `frontMatter`: set custom front matter entries as key/value. If set to `false`, then it will disable the frontmatter and print a level 1 title as the page title.
- `index`: enable/disable the index page for categories/groups, see [Docusaurus documentation](https://docusaurus.io/docs/sidebar/items#generated-index-page) &mdash; **ONLY FOR DOCUSAURUS**
- `sectionHeaderId`: enable/disable the generation of custom header IDs for permalinks. When disabled, field and argument names are printed without a link, since their headings have no known anchor. The syntax depends on the formatter:
  - Docusaurus 3.10 and later: `### Section {/* #ID */}` (see [Strict Heading IDs](https://docusaurus.io/blog/releases/3.10#strict-heading-ids) and [heading IDs](https://docusaurus.io/docs/markdown-features/toc#heading-ids)).
  - Fumadocs: `### Section [#ID]`.
  - Other formatters: the classic `### Section {#ID}`.
  - Starlight and Vocs have no custom header ID syntax, so the classic one is escaped as `### Section \{#ID\}` to keep the page valid MDX. It is only resolved if a remark plugin such as `remark-custom-heading-id` is configured.
  - DocFX does not support `{#ID}` by default, so its formatter appends an HTML anchor `<a id="ID"></a>` to the heading instead.
  - Override `formatMDXPermalink` in a [custom formatter](#formatter) to change it.

| Setting                      | CLI flag        | Default |
| ---------------------------- | --------------- | ------- |
| `docOptions.categorySort`    | _not supported_ | -       |
| `docOptions.frontMatter`     | _not supported_ | `{}`    |
| `docOptions.index`           | `--index`       | `false` |
| `docOptions.sectionHeaderId` | `--noSectionId` | `true`  |

```js title="docusaurus.config.js"
plugins: [
    [
      "@graphql-markdown/docusaurus",
       /** @type {import('@graphql-markdown/types').ConfigOptions} */
       {
        schema: "./schema/swapi.graphql",
        rootPath: "./docs",
        baseURL: "swapi",
        homepage: "./docs/swapi.md",
        // highlight-start
        docOptions: {
          frontMatter: {
            pagination_next: null, // disable page navigation next
            pagination_prev: null, // disable page navigation previous
            hide_table_of_contents: true, // disable page table of content
          },
          index: true, // enable generated index pages, same as CLI flag --index
          categorySort: "natural", // sort categories alphabetically and prefix with order numbers (01-objects, 02-queries, etc.)
          sectionHeaderId: false, // disable custom section header IDs (restores previous behavior)
        },
        // highlight-end
        loaders: {
          GraphQLFileLoader: "@graphql-tools/graphql-file-loader" // local file schema
        },
      },
    ],
  ],
```

#### Compatibility between options

The `categorySort` option works seamlessly with:

- **`hierarchy` option**: Works with all hierarchy types (`api`, `entity`, `flat`)
- **`groupByDirective` option**: When using custom groups, categories are sorted based on group names and prefixed accordingly
- **`deprecated` option**: Deprecated categories are sorted along with other categories

Example with `groupByDirective`:

```js
docOptions: {
  categorySort: "natural",      // Sort groups alphabetically and prefix with order numbers
},
groupByDirective: {
  directive: "doc",
  field: "category",
  fallback: "Common",
}
```

This generates folder names like: `01-common`, `02-internal`, `03-public`

### `printTypeOptions`

Use these options to toggle the type of information rendered on pages:

- `deprecated`: option for displaying deprecated entities (fields, values, operations).
  - `default`: deprecated entities are displayed with other entities.
  - `group`: deprecated entities are grouped.
  - `skip`: deprecated entities are not displayed (same as [`skipDocDirective`](#skipdocdirective)).
- `exampleSection`: configure example rendering based on directive data (see [Examples](/docs/guides/examples)).
- `hierarchy`: option for type folder structure:
  - `api`: folder structure by operations (`Operations` group) and types `Types` group based on GraphQL entity types.
  - `entity`: folder structure by GraphQL entity types (eg. queries, mutations, scalars, objects...).
  - `flat`: no folder structure (override [`groupByDirective`](#groupbydirective)). Filenames are prefixed with the entity kind to keep them unique, e.g. `objects-user.mdx` and `queries-user.mdx` (since 1.38.0). With the [Nuxt theme](/docs/guides/nuxt#single-page-reference), `flat` renders the whole API as a single-page reference.
  - _Namespaced operations are supported by default and generated as nested operation paths (See [Namespaced Operations](/docs/guides/namespaced-operations))._
- `parentTypePrefix`: prefix field names with the parent type name.
- `typeBadges`: add field type attributes badges.

| Setting                             | CLI flag                | Default   |
| ----------------------------------- | ----------------------- | --------- |
| `printTypeOptions.deprecated`       | `--deprecated <option>` | `default` |
| `printTypeOptions.exampleSection`   | n/a                     | —         |
| `printTypeOptions.hierarchy`        | `--hierarchy`           | `api`     |
| `printTypeOptions.parentTypePrefix` | `--noParentType`        | `true`    |
| `printTypeOptions.typeBadges`       | `--noTypeBadges`        | `true`    |

Use [`beforeComposePageTypeHook`](/docs/reference/hooks) to control section visibility and order. To customize the rendering of `printTypeOptions.deprecated: "group"`, see **[customize deprecated sections](/docs/guides/docusaurus#customize-deprecated-sections)**.

:::danger

Declaring a different option type in the CLI flag `hierarchy` and the config file `hierarchy` will generate an error.

:::

```js title="docusaurus.config.js"
plugins: [
    [
      "@graphql-markdown/docusaurus",
       /** @type {import('@graphql-markdown/types').ConfigOptions} */
       {
        schema: "./schema/swapi.graphql",
        rootPath: "./docs",
        baseURL: "swapi",
        homepage: "./docs/swapi.md",
        // highlight-start
        printTypeOptions: {
          deprecated: "group", // group deprecated entities, same as CLI flag --deprecated group
          exampleSection: {
            field: "example", // use directive field for example rendering
          },
          hierarchy: "entity",  // disable type API grouping, same as CLI flag --hierarchy entity
          parentTypePrefix: false, // disable parent prefix, same as CLI flag --noParentType
          typeBadges: false, // disable type attribute badges, same as CLI flag --noTypeBadges
        },
        formatter: require.resolve("./custom-mdx.cjs"), // use hook-based section composition
        // highlight-end
        loaders: {
          GraphQLFileLoader: "@graphql-tools/graphql-file-loader" // local file schema
        }
      },
    ],
  ],
```

```js title="custom-mdx.cjs"
const DocusaurusMDX = require("@graphql-markdown/docusaurus/mdx");

const beforeComposePageTypeHook = async (event) => {
  // Hide code and relations sections
  event.output = event.output.filter(
    (key) => key !== "code" && key !== "relations",
  );
};

module.exports = {
  ...DocusaurusMDX,
  beforeComposePageTypeHook,
};
```

#### Custom group names

The `api` option for `hierarchy` can use customized group names (defaults are `operations` and `types`). Pass an object instead of `api`, using the group name as key for the new name:

```js title="docusaurus.config.js"
plugins: [
    [
      "@graphql-markdown/docusaurus",
       /** @type {import('@graphql-markdown/types').ConfigOptions} */
       {
        // highlight-start
        printTypeOptions: {
          hierarchy: { // no customization 'hierarchy: "api"' (default)
            api: { // enable useApiGroup with custom groups name
              operations: "api", // rename the group 'operations' to 'api'
              //group 'types' left unchanged
            }
          }
        },
        // highlight-end
      },
    ],
  ],
```

### `groupByDirective`

Use a GraphQL directive for creating documentation categories (see [documentation categories](/docs/guides/group-by-directive)).

| Setting            | CLI flag                                                                  | Default     |
| ------------------ | ------------------------------------------------------------------------- | ----------- |
| `groupByDirective` | <code>--groupByDirective &lt;&#64;directive(field&#124;=fallback)></code> | `undefined` |

Accepts a string or an object (an invalid string throws an error):

```js
// string form
groupByDirective: "@doc(category|=Common)",

// object form
groupByDirective: { directive: "doc", field: "category", fallback: "Common" },
```

### `homepage`

The location of the landing page to be used for the documentation, relative to the current workspace (see [custom homepage](/docs/guides/docusaurus#custom-homepage)). The file will be copied to the root folder of the generated documentation.

The plugin provides a default page in `assets/generated`.

| Setting    | CLI flag                | Default        |
| ---------- | ----------------------- | -------------- |
| `homepage` | `--homepage <homepage>` | `generated.md` |

Set `homepage: false` to disable the homepage generation. The GraphQL-Markdown template for Docusaurus provides a customized homepage located at `static/index.md`.

:::warning Deprecated
The `-h <file>` shorthand of `--homepage` is deprecated. `-h` now shows the command help, and `-h <file>` still sets the homepage but logs a warning. Use `--homepage <file>` instead.
:::

### `id`

The identifier of the configuration instance. It is used for supporting [additional schemas](/docs/guides/additional-schema): each instance gets its own command `graphql-to-doc:<id>`, and it maps to the [GraphQL Config](/docs/reference/configuration#graphql-config) project of the same name.

| Setting | CLI flag        | Default   |
| ------- | --------------- | --------- |
| `id`    | _not supported_ | `default` |

## Content filtering

Which types and directives end up in the documentation.

### `onlyDocDirective`

The schema directive/s is used for selecting types to be rendered in the documentation.

The CLI flag supports multiple values separated by a space character, eg `--only @stable @beta`.

| Setting            | CLI flag                 | Default |
| ------------------ | ------------------------ | ------- |
| `onlyDocDirective` | `--only <@directive...>` | `[]`    |

It only applies to types with a location compatible with the directive, i.e. if the `onlyDocDirective` cannot be applied to a type (e.g. `ENUM`), then the type will be displayed. See also [`skipDocDirective`](#skipdocdirective).

### `skipDocDirective`

The schema directive/s is used for skipping types from documentation.

The CLI flag supports multiple values separated by a space character, eg `--skip @noDoc @deprecated`.

| Setting            | CLI flag                 | Default |
| ------------------ | ------------------------ | ------- |
| `skipDocDirective` | `--skip <@directive...>` | `[]`    |

Types with `@deprecated` directive can also be skipped using the setting **[`printTypeOptions.deprecated: "skip"`](#printtypeoptions)** or the flag `--deprecated skip`. See also [`onlyDocDirective`](#onlydocdirective).

:::danger

Declaring the same type in both `onlyDocDirective` and `skipDocDirective` will generate an error.

:::

### `decorators`

Select any node in the schema with a predicate and render a custom section, badge, or description text for it (see [decorators](/docs/reference/decorators)).

| Setting      | CLI flag        | Default     |
| ------------ | --------------- | ----------- |
| `decorators` | _not supported_ | `undefined` |

## Rendering

How pages are formatted, written and decorated.

### `formatter`

Provide a custom module for formatting output content. You can also use built-in formatter presets from [`@graphql-markdown/formatters`](https://github.com/graphql-markdown/graphql-markdown/tree/main/packages/formatters). `@graphql-markdown/docusaurus` comes with `@graphql-markdown/formatters/docusaurus` by default.

The value is a bare package name or a path to a module (for example `./lib/custom-mdx.cjs`). Relative paths must start with `./` or `../` (`../` is rejected in a GraphQL Config file), and resolve from the current working directory, not from the configuration file's folder. A path without that prefix is read as a package name. Which paths are accepted depends on where the setting is written: see [module paths](#module-paths).

| Setting     | CLI flag      | Default     |
| ----------- | ------------- | ----------- |
| `formatter` | `--formatter` | `undefined` |

:::caution

The `--formatter` CLI flag is only registered when the CLI is set up with a default formatter package, which is what `@graphql-markdown/docusaurus` does. The standalone `gqlmd` command does not expose it, so set `formatter` in your configuration file instead.

:::

The custom module can export individual formatter functions:

| Export                     | Type                                       | Description                                                                                                                                |
| -------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `formatMDXBadge`           | `(badge: { text, classname? }) => string`  | Format type badges                                                                                                                         |
| `formatMDXAdmonition`      | `(admonition, meta?) => string`            | Format callout/warning blocks                                                                                                              |
| `formatMDXBullet`          | `(text?: string) => string`                | Format bullet point separators                                                                                                             |
| `formatMDXDetails`         | `(option) => string`                       | Format collapsible sections                                                                                                                |
| `formatMDXFrontmatter`     | `(props?, formatted?, context?) => string` | Format page frontmatter                                                                                                                    |
| `formatMDXLink`            | `(link) => { text, url }`                  | Transform type links                                                                                                                       |
| `formatMDXNameEntity`      | `(name, parentType?) => string`            | Format named entity references                                                                                                             |
| `formatMDXPermalink`       | `(id) => string`                           | Format section header permalinks                                                                                                           |
| `formatMDXSpecifiedByLink` | `(url) => string`                          | Format scalar specification links. Receives an absolute `http(s)` URL; encode it for where you write it (for example as an HTML attribute) |
| `formatMDXTitle`           | `(title) => string`                        | Optional visible page title, printed after the frontmatter                                                                                 |

For detailed examples on formatter functions, see **[Other frameworks](/docs/guides/other-frameworks)**.

Additionally, the module can export:

| Export           | Type     | Description                                    |
| ---------------- | -------- | ---------------------------------------------- |
| `mdxDeclaration` | `string` | Import statements prepended to generated files |
| `mdxExtension`   | `string` | Custom file extension (defaults to `.mdx`)     |

The custom module can also export lifecycle hooks for customizing the generation process, see the **[hooks reference](/docs/reference/hooks)** and **[Hooks recipes](/docs/customize/hooks)**.

```js title="docusaurus.config.js"
plugins: [
    [
      "@graphql-markdown/docusaurus",
       /** @type {import('@graphql-markdown/types').ConfigOptions} */
       {
        schema: "./schema/swapi.graphql",
        rootPath: "./docs",
        baseURL: "swapi",
        homepage: "./docs/swapi.md",
        // highlight-start
        formatter: "./lib/custom-mdx.cjs",
        // highlight-end
        loaders: {
          GraphQLFileLoader: "@graphql-tools/graphql-file-loader" // local file schema
        }
      },
    ],
  ],
```

### `outputAdapter`

The destination for generated documentation. By default pages are written to the local filesystem under [`rootPath`](#rootpath)/[`baseURL`](#baseurl). Set an adapter to send them somewhere else instead — a CMS storage API, an object store, an in-memory map — without forking the renderer.

| Setting         | CLI flag | Default          |
| --------------- | -------- | ---------------- |
| `outputAdapter` | none     | local filesystem |

An adapter must provide `writeFile` and `readFile`, and may provide `ensureDir`:

```ts
interface OutputAdapter {
  writeFile: (filePath: string, content: string) => Promise<void>;
  readFile: (filePath: string) => Promise<string | undefined>;
  ensureDir?: (
    dirPath: string,
    options?: { forceEmpty?: boolean },
  ) => Promise<void>;
  removeFile?: (filePath: string) => Promise<void>;
}
```

Pages are written to the output destination at most 32 at a time. Set the `GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES` environment variable to a positive integer to change this, for example a lower value for a rate-limited remote destination.

See the **[output adapter reference](/docs/reference/output-adapter)** for the full contract, and [Output adapter](/docs/customize/output-adapter) for worked examples:

- [when each method is called](/docs/reference/output-adapter#when-each-method-is-called)
- [how paths map onto keys](/docs/reference/output-adapter#paths-are-keys)
- [which formatters read their output back](/docs/reference/output-adapter#reading-back)
- why [omitting `ensureDir`](/docs/reference/output-adapter#deleted-types) leaves pages for deleted types behind
- the [limitations](/docs/customize/output-adapter#limitations) worth knowing before relying on one in a pipeline

### `metatags`

Set page metadata in `<html>`, `<head>` using [Docusaurus head metadata](https://docusaurus.io/docs/markdown-features/head-metadata).

Meta tags are provided as a list of metadata objects, eg `[{ name: "robots", content: "noindex" }]` for `<meta name="robots" content="noindex" />`.

| Setting    | CLI flag        | Default |
| ---------- | --------------- | ------- |
| `metatags` | _not supported_ | `[]`    |

```js title="docusaurus.config.js"
plugins: [
    [
      "@graphql-markdown/docusaurus",
       /** @type {import('@graphql-markdown/types').ConfigOptions} */
       {
        schema: "./schema/swapi.graphql",
        rootPath: "./docs",
        baseURL: "swapi",
        homepage: "./docs/swapi.md",
        // highlight-start
        metatags: [
          { name: "robots", content: "noindex" }, // <meta name="robots" content="noindex" />
          { charset: "utf-8" }, // <meta charset="utf-8" />
        ],
        // highlight-end
        loaders: {
          GraphQLFileLoader: "@graphql-tools/graphql-file-loader" // local file schema
        }
      },
    ],
  ],
```

### `pretty`

Use [`prettier`](https://prettier.io) to format generated files. The `prettier` package has to be installed separately. If the package is not present locally, then the formatting will always be skipped.

| Setting  | CLI flag   | Default |
| -------- | ---------- | ------- |
| `pretty` | `--pretty` | `false` |

## Run behavior

How and when generation runs.

### `force`

Force generating documentation in an empty folder. `force` is its own setting, independent of [`diffMethod`](#diffmethod): the schema comparison is skipped and the documentation is always regenerated. If the folder located at `rootPath/baseURL` is not empty, then the plugin will delete the folder recursively and recreate it.

| Setting | CLI flag      | Default |
| ------- | ------------- | ------- |
| `force` | `-f, --force` | `false` |

### `diffMethod`

The method used to identify changes in the schema and decide whether the documentation is regenerated. It accepts two forms: an object that names a diff module to load (recommended), or a string.

#### Object form

```js
diffMethod: {
  module: "@graphql-markdown/diff", // required: package name or path
  method: "SCHEMA-DIFF",            // required: method name within the module
  options: {},                      // optional: passed to the module untouched
},
```

- `module`: the diff module to load — a bare package name or a path to a module (for example `./lib/my-diff.mjs`). Relative paths must start with `./` or `../` (`../` is rejected in a GraphQL Config file), and resolve from the current working directory, not from the configuration file's folder. A path without that prefix is read as a package name. Which paths are accepted depends on where the setting is written: see [module paths](#module-paths). The module is loaded lazily on the first check; a module that cannot be loaded, or that does not export a `checkSchemaChanges` function, stops the generation with an error.
- `method`: the comparison method name, interpreted by the module. `NONE` and `FORCE` are rejected in the object form: they are core settings, not module methods. Omit `diffMethod` (or use the string `"NONE"`) to skip diffing, and use [`force`](#force) to always regenerate.
- `options`: optional, passed to the module untouched. `method` and `options` set in a GraphQL Config file merge into the options of a module set in the Docusaurus plugin options or in code, so a third-party diff module must validate `options` in `validateOptions` and treat them as untrusted input.

Examples:

```js
// @graphql-markdown/diff, "SCHEMA-DIFF": compare schemas with GraphQL Inspector
// (identifies changes in the schema, including descriptions)
diffMethod: { module: "@graphql-markdown/diff", method: "SCHEMA-DIFF" },

// @graphql-markdown/diff, "SCHEMA-HASH": compare the SHA-256 hash of the schema
// (the hash covers applied directives and the order of definitions)
diffMethod: { module: "@graphql-markdown/diff", method: "SCHEMA-HASH" },

// @graphql-markdown/diff-inspector: GraphQL Inspector with rules,
// here ignoring description-only changes
diffMethod: {
  module: "@graphql-markdown/diff-inspector",
  method: "SCHEMA-DIFF",
  options: { rules: ["ignoreDescriptionChanges"] },
},

// your own diff module, see [custom diff module](/docs/customize/custom-diff-module)
diffMethod: { module: "./lib/my-diff.mjs", method: "MY-METHOD" },
```

The first-party modules are:

- `@graphql-markdown/diff`: the default choice, compares with the schema of the last generation (`SCHEMA-DIFF`, `SCHEMA-HASH`).
- `@graphql-markdown/diff-inspector`: the same comparison with configurable rules (`SCHEMA-DIFF`).
- `@graphql-markdown/diff-git`: for CI, compares with a git revision when there is no schema reference yet (`SCHEMA-DIFF`). Its only option is `options.ref`, required: the branch, `origin/<branch>`, tag or commit sha the existing docs were built from. See [compare with a git revision](/docs/customize/custom-diff-module#compare-with-a-git-revision-with-diff-git).

`@graphql-markdown/diff-inspector` supports the `SCHEMA-DIFF` method and these `options.rules` names: `ignoreDescriptionChanges`, `safeUnreachable`, `suppressRemovalOfDeprecatedField`, `dangerousBreaking`, `simplifyChanges` and `ignoreDirectives`. The `ignoreDirectives` rule requires `options.config.directives`, a non-empty array of directive names. An unknown rule, or a method the module does not support, stops the generation with an error.

#### String form

The string form still works, but module method strings are deprecated. Any other string (for example a typo such as `"SCHEMA_DIFF"`) throws an error listing the accepted values; use the object form for a custom diff module:

- `"NONE"` (default): no diff module is loaded and the documentation is always regenerated. Omit the setting, or keep the string.
- `"FORCE"`: same as `"NONE"`; use [`force`](#force) instead.
- `"SCHEMA-DIFF"` and `"SCHEMA-HASH"`: deprecated. These strings no longer load any diff module (including `@graphql-markdown/diff`): no schema comparison is done, the documentation is always regenerated, and one deprecation warning is logged per run. Install `@graphql-markdown/diff` and migrate to the object form (see [Upgrade to 1.47](/docs/guides/upgrade-1-47)).

With a diff module that stores a schema reference (such as `@graphql-markdown/diff`), the schema reference is saved in [`tmpDir`](#tmpdir) after each successful generation (never after a failed one). When the schema and the [`homepage`](#homepage) file are unchanged and the output folder already contains files, generation is skipped and a message says so. The documentation is generated when the schema or the `homepage` file changed, when there is no reference yet (`@graphql-markdown/diff-git` then compares with `ref` instead), or when the output folder is empty or missing. A custom `outputAdapter` is never skipped.

With an unchanged schema, the documentation is also generated once when [`changelog`](#changelog) is set, the changelog page does not exist yet, and a formatter or a custom module exports [`afterRenderFilesHook`](/docs/reference/hooks), where a navigation can be built (as the DocFX, mdBook, Docsify and YARD presets do). A hook that sets `event.output` to `false` still skips the generation.

:::note Changes that need `--force`
The comparison only looks at the schema and the content of the `homepage` file. After changing a setting that affects the output (`formatter`, `hierarchy`, `groupByDirective`...), or editing another local file that a setting points to, such as a custom formatter, run the generation with [`--force`](#force) to regenerate. [Watch mode](/docs/guides/watch-mode) restarts by itself when you edit a local formatter. Changing the `homepage` setting itself regenerates when the new file has other content. If the new file has the same content but another name, or if you set `false` or go back to the default page, use `--force`. Enabling [`changelog`](#changelog) with a preset that builds a navigation needs no `--force`.
:::

| Setting      | CLI flag                  | Default |
| ------------ | ------------------------- | ------- |
| `diffMethod` | `-d, --diff <diffMethod>` | `NONE`  |

The CLI flag takes a method name only; the object form is available in the configuration file.

Core does not bundle a diff module: install the one you configure. A configured module that cannot be loaded stops the generation with an error.

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npm install @graphql-markdown/diff
# or the Inspector module with configurable rules:
npm install @graphql-markdown/diff-inspector
# or, to compare with a git revision in CI:
npm install @graphql-markdown/diff-git
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm add @graphql-markdown/diff
# or the Inspector module with configurable rules:
pnpm add @graphql-markdown/diff-inspector
# or, to compare with a git revision in CI:
pnpm add @graphql-markdown/diff-git
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn add @graphql-markdown/diff
# or the Inspector module with configurable rules:
yarn add @graphql-markdown/diff-inspector
# or, to compare with a git revision in CI:
yarn add @graphql-markdown/diff-git
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bun add @graphql-markdown/diff
# or the Inspector module with configurable rules:
bun add @graphql-markdown/diff-inspector
# or, to compare with a git revision in CI:
bun add @graphql-markdown/diff-git
```

</TabItem>
</Tabs>

### `tmpDir`

The folder used by the [`diffMethod`](#diffmethod) setting for storing the schema reference (schema copy for `SCHEMA-DIFF`, signature for `SCHEMA-HASH`). The reference is saved there after each successful generation. See [`diffMethod`](#diffmethod) for when an unchanged schema skips generation. With a diff module and a custom [`homepage`](#homepage), a hash of that file is stored there too.

[`changelog`](#changelog) with the `git` source also caches the committed history there, in a `git-history-cache/` subfolder, whatever `diffMethod` is (`NONE` included). The schema reference and the `git-history-cache/` folder can be deleted safely: the next run recreates them. If `tmpDir` also contains your changelog snapshots (`changelog/` by default), keep those.

| Setting  | CLI flag             | Default             |
| -------- | -------------------- | ------------------- |
| `tmpDir` | `-t, --tmp <tmpDir>` | _User cache folder_ |

By default, each project gets its own private folder, named after the resolved output folder, so two projects never share a schema copy:

| OS      | Default location                                                                        |
| ------- | --------------------------------------------------------------------------------------- |
| Linux   | `$XDG_CACHE_HOME/graphql-markdown/diff/<id>` (or `~/.cache/graphql-markdown/diff/<id>`) |
| macOS   | `~/Library/Caches/graphql-markdown/diff/<id>`                                           |
| Windows | `%LOCALAPPDATA%\graphql-markdown\diff\<id>`                                             |

`<id>` is a short hash of the resolved output folder (`rootPath` + `baseURL`), so it stays the same from one run to the next. When no home folder can be found, the folder is `graphql-markdown-<uid>/diff/<id>` in the OS temp folder.

The default folder is checked before use: it must be a real folder (not a symbolic link), owned by the current user, and not writable by the group or by others. Its two parent folders are checked the same way. A folder of yours that is writable by others is set to `0700` first. If a check fails, a warning is logged, the schema is treated as changed, and nothing is read or written there. A folder you set with `tmpDir` or `--tmp` is used as is, without these checks.

:::tip Caching in CI
To skip regeneration and reuse the changelog history in CI, cache the default folder, or set `tmpDir` to a folder inside the workspace and cache that one. To compare with a git revision instead of caching the reference, see [`@graphql-markdown/diff-git`](/docs/customize/custom-diff-module#compare-with-a-git-revision-with-diff-git). Jobs that cached the former default `/tmp/@graphql-markdown/docusaurus` must switch to the new location.
:::

### `telemetry`

Enables or disables [anonymous usage telemetry](/docs/reference/telemetry). Set it to `false` to opt out; `true` only enables telemetry for programmatic use of `@graphql-markdown/core`, and never overrides `DO_NOT_TRACK`, `GRAPHQL_MARKDOWN_TELEMETRY_DISABLED` or `gqlmd telemetry disable`.

| Setting     | CLI flag         | Default |
| ----------- | ---------------- | ------- |
| `telemetry` | `--no-telemetry` | _on_    |

### `--watch`

Generates the documentation, then regenerates it each time the schema changes. For development only: it is not meant for CI or production builds. There is no matching setting, so the flag cannot be put in a configuration file. It cannot be combined with `--print-config`.

| Setting | CLI flag      | Default |
| :------ | :------------ | :------ |
|         | `-w, --watch` | `false` |

See [Watch mode](/docs/guides/watch-mode) for what is watched, how remote schemas are polled and when the process restarts itself.

### `--watch-interval`

Seconds between two polls of a remote schema (URL, `git:`, `github:` or custom loader pointers). Requires `--watch`. The minimum is 20 seconds, a lower value throws. `github:` pointers are polled at most once a minute: a lower value is raised to 60 for them, with a notice.

| Setting | CLI flag                     | Default |
| :------ | :--------------------------- | :------ |
|         | `--watch-interval <seconds>` | `60`    |

### `--watch-clean`

Empties the output folder before the first run of the watch session, as [`force`](#force) does for that run only. Use it to remove pages left over from before the session. Requires `--watch`.

| Setting | CLI flag        | Default |
| :------ | :-------------- | :------ |
|         | `--watch-clean` | `false` |

### `--print-config`

Prints the configuration that `graphql-to-doc` would use, then stops: nothing is generated, no file is written and no telemetry is sent. The configuration is the merged result of the [configuration lifecycle](/docs/reference/configuration#configuration-lifecycle), with your CLI flags applied.

Use it to check which settings a Docusaurus plugin instance ends up with. With the standalone CLI, use [`gqlmd config show`](#gqlmd-config-show) instead.

| Setting | CLI flag         | Default |
| :------ | :--------------- | :------ |
|         | `--print-config` | `false` |

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npx docusaurus graphql-to-doc --print-config
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm exec docusaurus graphql-to-doc --print-config
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn docusaurus graphql-to-doc --print-config
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bunx docusaurus graphql-to-doc --print-config
```

</TabItem>
</Tabs>

It cannot be combined with [`--watch`](#--watch).

#### Output format

`--format <format>` chooses how the configuration is printed. It needs `--print-config` on `graphql-to-doc`, and also works with `gqlmd config show`.

| Format    | Output                                  |
| :-------- | :-------------------------------------- |
| `inspect` | Node.js inspect output (default)        |
| `json`    | JSON                                    |
| `yaml`    | YAML                                    |
| `mjs`     | JavaScript module, `export default {…}` |

Every format prints the same data: the options GraphQL-Markdown uses internally, such as `schemaLocation` and `outputDir`. It is not a configuration file, so don't load it back as one.

In `json`, `yaml` and `mjs`:

- functions (hooks, loaders) appear as `"[Function name]"`;
- adapters and other class instances print their fields.

For example, `npx docusaurus graphql-to-doc --print-config --format json` prints (excerpt):

```json
{
  "baseURL": "api",
  "diffMethod": "NONE",
  "homepageLocation": "[Symbol graphql-markdown.homepage.builtin]",
  "id": "default",
  "linkRoot": "/",
  "outputDir": "docs/api",
  "schemaLocation": "./schema.graphql"
}
```

#### Secrets

The printed configuration hides secrets in every format. These values are replaced by `***`:

- credentials, query values and fragments in URLs;
- every value under `headers`;
- any key that looks like a secret: `token`, `authorization`, `auth`, `bearer`, `apiKey`, `privateKey`, `password`, `passphrase`, `jwt`, `key`, and similar names.

URLs are masked the same way in the generation logs. A query parameter without a value is masked as a whole, and a token in the URL path (`/v1/<token>/graphql`) is not masked.

Check the output anyway before sharing it.

### `gqlmd config show`

Prints the configuration of a GraphQL Config project, the way `gqlmd graphql-to-doc` would use it. Nothing is generated and no telemetry is sent. `gqlmd config` alone does the same.

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npx gqlmd config show --id admin --format yaml
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm exec gqlmd config show --id admin --format yaml
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn gqlmd config show --id admin --format yaml
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bunx gqlmd config show --id admin --format yaml
```

</TabItem>
</Tabs>
=======

- `--id <id>` selects the project (default: `default`). An unknown id fails with the list of known ids.
- `--format <format>` sets the [output format](#output-format).
- The [CLI flags](#cli-flags) of `graphql-to-doc` (for example `-s`, `-r` and `-b`) override settings, as they do when generating. The watch flags are not accepted.

The output follows the same rules as [`--print-config`](#--print-config), including [secret masking](#secrets). Docusaurus sites use `--print-config` instead, because `gqlmd` doesn't read `docusaurus.config.*`.

### `--config`

:::warning

`--config` still works and prints the same output, but logs a warning. It will be removed in a future minor release.

:::

Replace it with `--print-config` on Docusaurus, or with `gqlmd config show` on the standalone CLI:

```diff
- npx docusaurus graphql-to-doc --config
+ npx docusaurus graphql-to-doc --print-config
```

```diff
- npx gqlmd graphql-to-doc --config
+ npx gqlmd config show
```

| Setting | CLI flag   | Default |
| :------ | :--------- | :------ |
|         | `--config` | `false` |

## Schema changelog

Publish a "what changed in the API" page next to the generated documentation, built from git history or from snapshot files. See [Publish a schema changelog](/docs/guides/schema-changelog) for a setup guide.

### `changelog`

Opt-in setting, off by default: the changelog page (`SCHEMA_CHANGELOG.md` or `.mdx`) is generated only when this option is set. It requires the optional `@graphql-markdown/changelog` package; when the package is not installed, a warning is logged and the changelog page is not written; a page from an earlier run stays, unless you use `--force`. The `git` source (default) also requires `@graphql-markdown/diff-git`; when it is not installed, a warning with the install command is logged, the documentation is generated, and the changelog page is not written. The `snapshot` source does not need `@graphql-markdown/diff-git`, and no git library is installed or loaded. There is no CLI flag: set it in your configuration file.

| Setting     | CLI flag        | Default |
| ----------- | --------------- | ------- |
| `changelog` | _not supported_ | _off_   |

The value is an object. Unknown keys throw an error that names each unsupported key and suggests the closest supported one for a likely typo.

| Key      | Type                  | Default                        | Purpose                                                                                                                                                                                |
| -------- | --------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source` | `"git" \| "snapshot"` | `"git"`                        | History source: commits touching the schema files, or snapshot files                                                                                                                   |
| `since`  | `string`              | _none_                         | Git ref (tag or commit sha): only the main-line commits of `since..HEAD` are listed; a date throws; also cuts the [badge window](/docs/guides/schema-changelog#fallbacks-and-messages) |
| `labels` | `"tags" \| "dates"`   | `"tags"`                       | Entry label: the tag pointing at the commit (else the commit date), or the date                                                                                                        |
| `diff`   | `object`              | plain `@graphql-markdown/diff` | Diff module comparing schema revisions, see [`changelog.diff`](#changelogdiff)                                                                                                         |
| `file`   | `string`              | `.graphql-markdown/changelog/` | Snapshot directory, for `source: "snapshot"`; non-default instance `id`: `.graphql-markdown/changelog-<id>/`; [where it may be](#changelog) depends on where it is set                 |
| `badges` | `boolean \| object`   | `false`                        | Show new / updated badges for the latest changes, see [`changelog.badges`](#changelogbadges)                                                                                           |

```js title="docusaurus.config.js"
plugins: [
    [
      "@graphql-markdown/docusaurus",
       /** @type {import('@graphql-markdown/types').ConfigOptions} */
       {
        schema: "./schema/swapi.graphql",
        rootPath: "./docs",
        baseURL: "swapi",
        // highlight-start
        changelog: {
          source: "git",
          since: "v1.0.0",
          labels: "tags",
        },
        // highlight-end
        loaders: {
          GraphQLFileLoader: "@graphql-tools/graphql-file-loader" // local file schema
        },
      },
    ],
  ],
```

With `source: "git"` (default), the schema must be SDL files committed to the git repository: a URL, introspection or code-first schema is rejected with an error pointing to `source: "snapshot"` (logged as a warning, as described below).

**Entries.** The commits on the main line ([`git log --first-parent`](/docs/guides/schema-changelog#git-source-default)) changing the schema files are listed newest first (with `since`, only those of `since..HEAD`) and the schema is loaded at each of them: each entry is compared with the previous valid schema on the main line. The files are those the `schema` location selects, `!` exclusions included: see [Which files are read](/docs/guides/schema-changelog#which-files-are-read). A merge commit is one entry holding the changes of its branch. A commit that edits schema files without changing the schema has no entry, unless it is the oldest or a tagged one. A commit whose schema is invalid is [skipped with a warning](/docs/guides/schema-changelog#when-an-old-commit-has-an-invalid-schema) naming the commit. Without any entry, the page says "No schema changes recorded." Uncommitted working-tree changes appear as an **Unreleased** entry, computed on every run and never cached.

**Limits.** At most 100 entries are listed and 10,000 commits read. If no valid older schema is found to compare the oldest entry with, that commit has no entry and a warning names it. At most 1,000 commits changing the schema files are loaded: beyond that, older entries are not listed and a warning says so. The page can then be empty, when the commits loaded do not change the schema. A commit holding more than 1,000 schema files is invalid, and at `HEAD` this limit stops the changelog.

**Cache.** Warnings about skipped commits are logged when the history is computed, not when it is read from the cache; the `HEAD` warning is logged on every run. The committed history is cached in [`tmpDir`](#tmpdir), keyed by HEAD sha, configuration and package versions (diff-git, diff, a package `diff.module` and its `@graphql-inspector/core`), so an upgrade of these rebuilds the history. On Deno and with JSR packages, the diff module and `@graphql-inspector/core` versions are only read when the diff package (`@graphql-markdown/diff` by default) is a direct dependency installed in the project's `node_modules` folder. Otherwise, upgrading another diff module or `@graphql-inspector/core` does not rebuild the history: delete the `git-history-cache/` folder in `tmpDir` to do so. The same applies with Yarn PnP to a diff package that does not export its `package.json`. Editing a local diff module (a file path in `diff.module`) also rebuilds the history, but editing a file it imports does not. A shallow clone is detected and logged once with the `fetch-depth: 0` fix, and its history is not cached.

With `source: "snapshot"`, entries are read from the `file` directory: one JSON file per entry (`<date>-<hash>.json`), each holding the changes and the full SDL of that schema version. Each entry also lists the entries it follows (`parents`), which the next update compares with. Entry files that are symbolic links are not read.

Where the snapshot folder may be:

| Where `file` is set                                                                                       | Allowed location   |
| --------------------------------------------------------------------------------------------------------- | ------------------ |
| Not set (default folder)                                                                                  | inside the project |
| GraphQL Config file, in any format (`.graphqlrc.yml`, `graphql.config.js`, …)                             | inside the project |
| Docusaurus plugin options, or options you pass yourself to the `@graphql-markdown/core` API from a script | anywhere           |

The project is the folder where you run the command or the build. Inside it means without `..` traversal or symlinks leaving it. This prevents a linked folder or a `file` setting committed to the repository from making them use a snapshot folder elsewhere on your machine.

If the folder is not allowed, is a broken link, or cannot be checked or read (missing permissions, or a file in its place), a docs build logs a warning and does not write the changelog page; a page from an earlier run stays, unless you use `--force`. If the snapshot folder is a link that is not allowed, or a broken link, replace the link by the real folder, with its files, so that the history is kept. If `file` points outside the project, move the existing folder into the project and set `file` to it. `gqlmd changelog update` does not read the Docusaurus plugin options, so it cannot write snapshots outside the project.

Entries are recorded only by [`gqlmd changelog update`](#gqlmd-changelog-update), never by a docs build, so CI builds stay read-only and reproducible.

The generated page is written at the output root, after the homepage, through the configured [`outputAdapter`](#outputadapter): entries newest first, changes grouped into Breaking / Dangerous / Safe / Other, all messages and labels MDX-escaped like descriptions and long messages truncated. A changelog failure is logged as a warning and never fails the documentation generation.

#### `changelog.diff`

The diff module used to compare two schema revisions. It takes the same object form as [`diffMethod`](#diffmethod) — `{ module, method, options? }`, the string form is not accepted — with the same module specifier rules. It defaults to the plain `@graphql-markdown/diff` comparison (no rules), **independently of `diffMethod`**: the rules chosen to skip regeneration (for example `ignoreDescriptionChanges`) are often not what a changelog should hide. `@graphql-markdown/diff-git` cannot be set here: this setting needs a module that compares two schemas, and it compares the current schema with a git revision. If the module cannot be loaded, the changelog page is not written (a page from an earlier run stays, unless you use `--force`) and a warning names `changelog.diff`; `gqlmd changelog update` stops with an error and records nothing.

```js
changelog: {
  // highlight-start
  diff: {
    module: "@graphql-markdown/diff-inspector",
    method: "SCHEMA-DIFF",
    options: { rules: ["ignoreDescriptionChanges"] },
  },
  // highlight-end
},
```

#### `changelog.badges`

Show **new** and **updated** badges (lowercase, like the `deprecated` badge) on the types, operations, fields, input fields and enum values changed in the latest changes. The value is `true` (same as `{ latest: "entry" }`) or an object:

- `latest` (required): `"entry"` badges the newest entry with changes. `"release"` badges the entries released in the latest git tag (after the previous tag, up to the latest tag); with no tags, or a snapshot source, a [warning is logged and the newest entry is used](/docs/guides/schema-changelog#fallbacks-and-messages).
- `includeUnreleased` (boolean, needs `latest: "release"`): also badge the commits after the latest tag and the "Unreleased" entry.

`changelog.since` and the fixed 100-entry cap can cut the window, see [Fallbacks](/docs/guides/schema-changelog#fallbacks-and-messages). Errors are thrown for: a missing `latest`; a `latest` that is not `"entry"` or `"release"` (to start the history at a ref, use `changelog.since`); a non-boolean `includeUnreleased`; `includeUnreleased` without `latest: "release"`; unknown keys. It needs a diff module that reports `changePath` and `category`, as the default diff and `@graphql-markdown/diff-inspector` do; a custom diff module that does not gets no badge and a warning is logged. See [Show New and Updated badges](/docs/guides/schema-changelog#show-new-and-updated-badges).

### `gqlmd changelog update`

Record a new snapshot entry for a [`source: "snapshot"`](#changelog) changelog. The current schema is diffed against the last entry (the baseline), and one JSON file (`<date>-<hash>.json`) holding the changes and the full SDL of this schema version is written to the [`changelog.file`](#changelog) directory. When `file` is not set, the [default directory](#changelog) is used. The command stops with an error if the snapshot folder, default or set with `file`, leads outside the project, is a broken link, or cannot be checked or read (missing permissions, or a file in its place). Nothing is written and the existing entries are not changed. Restore the permissions, or put the folder back from version control, then run the command again. Do not point `file` to a new folder to get past the error: the history would start again from an empty folder. If the folder does not exist, there is no history yet: the whole schema is recorded as a first entry. Check the path in `file` if you expected existing entries, or if the error says that it is not a folder. Run it locally, or as a pull-request step, and commit the snapshot folder: a docs build never writes snapshot files. The command reads the `changelog` option from your GraphQL Config file, not from the Docusaurus plugin options: if you use Docusaurus, see [the setup of the snapshot source](/docs/guides/schema-changelog#snapshot-source-remote-schemas). There is no matching setting.

The baseline is the `<date>-<hash>.json` entry that no other entry names in its `parents`, the names of the entry files it follows (none for the first entry). An entry without `parents` follows the previous one by name, and a name whose file is missing is ignored. An entry that cannot be read, and that another one follows, is treated like one without `parents`, with a warning to restore it from version control. After a merge of branches, several entries are followed by none: the command records the changes that none of them has, and the new entry follows them all. Its date is always after the ones it follows, with a warning when one of them is in the future. Entry files with another name are used only when there is no such file; the one with the most recent date inside is then the baseline. If such a file cannot be read, it is skipped with a warning. When no other one is left, the update fails if a file could not be opened (missing permissions, for example). Restore the permissions of the snapshot folder and its entry files, or put them back from version control. If every file could be opened but none can be used, the whole schema is recorded as a first entry. A hand-named baseline that is well formed but whose SDL cannot be loaded is not skipped: the update fails.

One entry file is at most 64 MiB. The limit is fixed, it is not a setting. The first entry is usually the largest, because it lists the whole schema as additions: the file is usually 10 to 30 times the size of the schema, and more for a schema with many short fields, arguments or enum values. A schema under 1 MB normally fits. The command fails without writing anything when:

- **The new entry is larger than 64 MiB.** Use the [git source](#changelog) instead. It needs SDL files in the repository, so for a remote schema, first save the schema as an SDL file, commit it on each change, and set `schema` to that file.
- **The new entry could not be read back**, because the [`changelog.diff`](#changelogdiff) module returns changes in an unexpected shape, or because the schema cannot be loaded again from its SDL. The error names the cause. For a custom module, see [the shape of a change](/docs/customize/custom-diff-module#shape-of-a-change).
- **An entry needed as baseline cannot be used** (one that no entry follows or, after a merge, one needed to compare the branches), for example because it is not valid JSON, is larger than 64 MiB, or holds an SDL that cannot be loaded. Restore the file from version control if it was damaged. Otherwise, delete it so that the next update compares with the entry before it. If there is no earlier entry, the next update records the whole schema as a first entry.
- **The entries follow each other in a circle**, after `parents` was edited. Restore the files from version control.

A docs build skips an entry it cannot read, with a warning. If no entry is left and one could not be opened, it does not write the changelog page. It keeps at most 256 MiB of entry files in total, newest first, and stops after skipping 256 MiB of files it cannot read. Older entries are then left out of the page, with a log message.

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npx gqlmd changelog update
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm exec gqlmd changelog update
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn gqlmd changelog update
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bunx gqlmd changelog update
```

</TabItem>
</Tabs>

While it runs, the command holds a lock file, `.update.lock`, in the snapshot folder, and removes it at the end. Do not commit it: add `.update.lock*` to your `.gitignore`. If it was already committed, remove it with `git rm`: a fresh checkout makes it look recent, and the command fails in CI. When another update holds the lock, the command stops with "Another changelog update is running" and an error code: wait for that update to finish, then run the command again. If no other update is running, a previous one crashed: run the command again after 60 seconds and it takes over the lock. There is nothing to delete.
