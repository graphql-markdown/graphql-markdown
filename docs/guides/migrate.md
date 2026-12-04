---
sidebar_position: 95
description: Migrate from SpectaQL, Magidoc, Redocly or graphql-docs to GraphQL-Markdown with one command that reads your current configuration.
keywords:
  - migrate from SpectaQL
  - SpectaQL alternative
  - Magidoc alternative
  - Redocly GraphQL docs
  - graphql-docs
  - GraphQL documentation generator
---

# Migrate from another GraphQL docs generator

One command reads the configuration of your current GraphQL docs generator and sets up GraphQL-Markdown with the same schema source, site title and request headers. It never edits or removes the old tool's files, so you can compare both outputs before you switch.

## Run the migration

In an existing project, run the scaffolder with `--from` and the folder for the generated docs:

```shell
npm create graphql-markdown-docs@latest -- --from spectaql --output docs/api
```

To create a new site instead, name the new folder. The scaffolder reads the old config from the current folder, and the old tool must have a single schema source:

```shell
npm create graphql-markdown-docs@latest my-docs -- --from spectaql:./spectaql.yml
```

The `--from` value is a tool id:

| Tool id        | Tool                                                                       |
| -------------- | -------------------------------------------------------------------------- |
| `spectaql`     | [SpectaQL](https://github.com/anvilco/spectaql)                            |
| `magidoc`      | [Magidoc](https://magidoc.js.org)                                          |
| `redocly`      | [Redocly](https://redocly.com) Realm and Reunite                           |
| `graphql-docs` | [graphql-docs](https://github.com/brettchalupa/graphql-docs), the Ruby gem |

Only tools with a release in the last 12 months are supported.

Add the config path after a colon, as in `--from magidoc:config/magidoc.mjs`, when the config is not in its usual place. Without a path, the scaffolder looks in your `package.json` scripts and for the tool's default file names.

Use `--dry-run` to preview what the scaffolder would write before it writes anything.

If you leave out `--from` in an existing project, the scaffolder checks for traces of a supported tool. When it finds exactly one, it asks whether to import its settings. It never offers Magidoc this way, because reading a Magidoc config runs it. With `--yes`, it asks nothing, so you must pass `--from` to import.

A `--schema` flag always wins over the imported schema source, and `--title` over the imported title.

The output folder is always your choice. The prompt shows where the old tool wrote its output, so you can reuse that folder or pick another one.

When it finishes, the CLI lists the environment variables to set, the settings it could not import, and the command to remove the old tool.

### Several schema sources

When the old tool lists several schema files, the scaffolder writes them all as a `schema:` list in `.graphqlrc`. They must all be of the same kind, for example all SDL files: for a mix of files and URLs, pass `--schema`.

A new site takes a single schema file. A glob that matches one file is used as that file. For several files, add GraphQL-Markdown to the existing project instead, which keeps the list or the glob.

## Request headers

The scaffolder never copies header values, because they often hold secrets. Each header becomes a reference to an environment variable named `GQLMD_HEADER_<NAME>`, where `<NAME>` is the header name in upper case with other characters replaced by `_`. An `Authorization` header gives this `.graphqlrc`:

```yaml
schema: "https://api.example.com/graphql"
extensions:
  graphql-markdown:
    loaders:
      UrlLoader:
        module: "@graphql-tools/url-loader"
        options:
          headers:
            Authorization: "${GQLMD_HEADER_AUTHORIZATION}"
```

Set the variable before you generate the docs:

```shell
export GQLMD_HEADER_AUTHORIZATION="Bearer <your token>"
```

A value that is already an `${ENV_VAR}` reference is kept as it is. Two headers that would get the same variable name get a numbered suffix, such as `GQLMD_HEADER_X_API_KEY_2`. Headers are only imported when the schema is loaded from a URL. For more on loaders, see [Schema loading](/docs/guides/schema-loading).

## From SpectaQL

```shell
npm create graphql-markdown-docs@latest -- --from spectaql --output docs/api
```

The scaffolder reads the YAML config you pass, the file named in your `spectaql` script, or a `spectaql.yml`, `spectaql.yaml` or `config.yml` file with an `introspection` section. Options in the `spectaql` script, such as `--schema-file` or `-H`, win over the YAML file, as they do in SpectaQL.

| SpectaQL                                                 | GraphQL-Markdown                                                  |
| -------------------------------------------------------- | ----------------------------------------------------------------- |
| `introspection.schemaFile`, `introspectionFile` or `url` | `schema` in `.graphqlrc`                                          |
| `introspection.headers`, `-H`                            | `UrlLoader` headers, as [environment variables](#request-headers) |
| `info.title`                                             | Site title                                                        |
| `spectaql.targetDir`                                     | Shown as a hint when you choose the output folder                 |
| `@spectaql` directive                                    | See [The `@spectaql` directive](#the-spectaql-directive)          |
| `metadataFile`, dynamic examples                         | Not imported, see [Examples](/docs/guides/examples)               |
| `*DocumentedDefault`, `hideUnusedTypes`                  | Not imported, see below                                           |
| `info.description`, `x-introItems`                       | Not imported, write a page                                        |
| `servers`                                                | Not imported, document endpoints on a page                        |
| Logo, favicon, theme directory                           | Not imported, use your framework's theme settings                 |

SpectaQL treats `schemaFile`, `introspectionFile` and `url` as alternatives, so the scaffolder imports the first one it finds, in that order.

### The `@spectaql` directive

SpectaQL lets an SDL schema use `@spectaql(options: [...])` without defining it, because SpectaQL adds the definition when it builds. GraphQL-Markdown loads your schema as it is, so such a schema fails with `Unknown directive "@spectaql"`.

When the scaffolder finds the directive used but not defined in your SDL files, it loads the schema with the `assumeValidSDL` loader option, which accepts the unknown directive:

```yaml
schema: "./schema/api.graphql"
extensions:
  graphql-markdown:
    loaders:
      GraphQLFileLoader:
        module: "@graphql-tools/graphql-file-loader"
        options:
          assumeValidSDL: true
```

It follows the `spectaqlDirective` settings of your config: nothing is scanned when `enable` is `false`, and a custom `directiveName` is used instead of `spectaql`.

With `assumeValidSDL`, GraphQL-Markdown ignores the directive. That has two consequences:

- Items marked `{ key: "undocumented", value: "true" }` are published. The scaffolder warns with their count. To hide them, mark them with a directive of your own, such as `@noDoc`, and list it in [`skipDocDirective`](/docs/reference/settings#skipdocdirective).
- Examples from `example` and `examples` keys are not shown. To render them, add the directive definition to your schema and follow the [`@spectaql` example parser](/docs/guides/examples#advanced-options), which needs a JavaScript config file.

### Without the scaffolder

A typical SpectaQL config:

```yaml
introspection:
  url: https://api.example.com/graphql
  headers:
    Authorization: Bearer abc123
info:
  title: Example API
```

The equivalent `.graphqlrc`, with the header read from an environment variable:

```yaml
schema: "https://api.example.com/graphql"
extensions:
  graphql-markdown:
    loaders:
      UrlLoader:
        module: "@graphql-tools/url-loader"
        options:
          headers:
            Authorization: "${GQLMD_HEADER_AUTHORIZATION}"
```

### Not migrated

- Examples from metadata files and example generators. See [Examples](/docs/guides/examples) for directive-based examples in GraphQL-Markdown.
- Hiding undocumented types by default: use [`onlyDocDirective`](/docs/reference/settings#onlydocdirective) or [`skipDocDirective`](/docs/reference/settings#skipdocdirective).
- Intro content: move `info.description` and `x-introItems` to a page of your docs framework.
- `servers`: document the endpoints on a page.
- Logo, favicon and theme: use the theme settings of your docs framework.

## From Magidoc

```shell
npm create graphql-markdown-docs@latest -- --from magidoc --output docs/api
```

:::warning

Magidoc's config is code. The scaffolder loads `magidoc.mjs` (or the path you give) to read it, which runs it. Only migrate a project you trust.

:::

| Magidoc                                        | GraphQL-Markdown                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| `introspection` with `type: 'url'` and `url`   | `schema` in `.graphqlrc`                                          |
| `introspection.headers`                        | `UrlLoader` headers, as [environment variables](#request-headers) |
| `introspection` with `type: 'sdl'` and `paths` | `schema` in `.graphqlrc`                                          |
| `website.options.appTitle`                     | Site title                                                        |
| `website.output`                               | Shown as a hint when you choose the output folder                 |
| `introspection` type `raw` or `none`           | Not imported, pass `--schema`                                     |
| `website.options.pages`                        | Not imported, write pages in your docs framework                  |
| `website.template`                             | Not imported, use your framework's theme settings                 |

### Without the scaffolder

A typical Magidoc config:

```js title="magidoc.mjs"
export default {
  introspection: {
    type: "sdl",
    paths: ["./schema/*.graphql"],
  },
  website: {
    template: "carbon-multi-page",
    options: { appTitle: "Example API" },
  },
};
```

The equivalent `.graphqlrc`:

```yaml
schema: "./schema/*.graphql"
```

### Not migrated

- `raw` and `none` introspection: pass your schema source with `--schema`.
- Custom pages: write them as pages in your docs framework.
- Template and branding: use the theme settings of your docs framework.

## From Redocly

```shell
npm create graphql-markdown-docs@latest -- --from redocly --output docs/api
```

The scaffolder reads `redocly.yaml`, or the path you give, as YAML. It never runs anything from your project. Paths are relative to the folder of `redocly.yaml`.

| Redocly                                          | GraphQL-Markdown                                  |
| ------------------------------------------------ | ------------------------------------------------- |
| `apis.<name>.root` pointing to a `.graphql` file | `schema` in `.graphqlrc`                          |
| `.graphql` files in the project, without `apis`  | `schema` in `.graphqlrc`                          |
| `graphql.info.title`                             | Site title                                        |
| Folder of the schema file                        | Shown as a hint when you choose the output folder |
| `graphql.info` description, contact, license     | Not imported, write an overview page              |
| `sidebars.yaml`                                  | Not imported, use your framework's sidebar        |
| `mockServer`, `servers`, Replay                  | Not imported, document endpoints on a page        |

Redocly also renders Markdown pages. To keep your Redocly site, add GraphQL-Markdown with `--framework generic` and generate the GraphQL pages into a folder of your Redocly content.

### Without the scaffolder

A typical `redocly.yaml`:

```yaml title="redocly.yaml"
apis:
  example:
    root: ./graphql/schema.graphql
graphql:
  info:
    title: Example API
```

The equivalent `.graphqlrc`, next to `redocly.yaml`:

```yaml
schema: "./graphql/schema.graphql"
```

## From graphql-docs

```shell
npm create graphql-markdown-docs@latest -- --from graphql-docs --output docs/api
```

The scaffolder reads how your project calls the [graphql-docs](https://github.com/brettchalupa/graphql-docs) gem, as text. It never runs Ruby. It looks in the `Rakefile`, `lib/tasks/*.rake`, `.env`, the `Makefile`, `bin/` scripts and `package.json` scripts, or only in the file you give. It finds the schema file in:

- `GraphQLDocs.build(filename: "schema.graphql")` and `options[:filename] = "schema.graphql"`,
- the arguments of the `graphql-docs:generate` rake task,
- the `GRAPHQL_SCHEMA_FILE` environment variable,
- a `graphql-docs schema.graphql` command.

Comments are ignored. Paths are relative to the project folder.

| graphql-docs                            | GraphQL-Markdown                                         |
| --------------------------------------- | -------------------------------------------------------- |
| `filename`, schema argument             | `schema` in `.graphqlrc`                                 |
| `output_dir`, `-o` (default `./output`) | Shown as a hint when you choose the output folder        |
| `schema:` (a Ruby schema class)         | Not imported, dump the schema to SDL and pass `--schema` |
| `landing_pages`                         | Not imported, write pages in your docs framework         |
| `templates`, `renderer`, `classes`      | Not imported, use your framework's theme and layouts     |
| `base_url`                              | Not imported, pass `--site-base`                         |
| `GraphQLDocs::App` (Rack app)           | Not imported: GraphQL-Markdown builds static pages       |

When the build uses a Ruby schema class instead of a file, dump it to SDL first, for example with graphql-ruby's `rake graphql:schema:idl` or `MySchema.to_definition`, and pass the file with `--schema`.

To remove the gem afterwards, the CLI prints `bundle remove graphql-docs`.

### Without the scaffolder

A typical Rake task:

```ruby title="Rakefile"
require "graphql-docs"

task :docs do
  GraphQLDocs.build(filename: "schema.graphql", output_dir: "./output")
end
```

The equivalent `.graphqlrc`:

```yaml
schema: "./schema.graphql"
```

## After the migration

1. Run the script the scaffolder added to your `package.json`:

   ```shell
   npm run gqlmd
   ```

2. Check the generated output against your old docs.
3. Remove the old tool. The CLI prints the exact command, for example:

   ```shell
   npm remove spectaql
   ```
