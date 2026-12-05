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

The scaffolder can read the configuration of your current GraphQL docs tool and set up GraphQL-Markdown with the same schema and request headers. For a new site, it also reuses the site title.

It never changes or deletes the files of your current tool. You can compare both outputs before you switch.

Supported tools:

| Tool                                                                    | `--from` value |
| ----------------------------------------------------------------------- | -------------- |
| [SpectaQL](https://github.com/anvilco/spectaql)                         | `spectaql`     |
| [Magidoc](https://magidoc.js.org)                                       | `magidoc`      |
| [Redocly](https://redocly.com) Realm and Reunite                        | `redocly`      |
| [graphql-docs](https://github.com/brettchalupa/graphql-docs) (Ruby gem) | `graphql-docs` |

## Migrate in 5 steps

These steps add GraphQL-Markdown to your existing project. To create a separate new site instead, see [Create a new site](#create-a-new-site).

1. Preview the changes. Nothing is written with `--dry-run`:

   ```shell
   npm create graphql-markdown-docs@latest -- --from spectaql --output docs/api --dry-run
   ```

2. Run the same command without `--dry-run`.

3. Set the environment variables the scaffolder lists, if any. See [Request headers](#request-headers).

4. Generate the docs with the command the scaffolder prints at the end, usually `npm run gqlmd`. Compare them with your current docs.

5. Remove your current tool. The scaffolder prints the command, for example `npm remove spectaql`. It prints none for Redocly, which often hosts your other docs too.

## Options

- **Config path**: when the config is not in its usual place, add its path after a colon: `--from magidoc:config/magidoc.mjs`. The path is relative to the folder you run the command from, as for `--schema`.
- **Output folder**: always your choice. The prompt suggests the folder your current tool writes to.
- **Your values win**: `--schema` replaces the imported schema, and the scaffolder then drops the imported [request headers](#request-headers) and loader options, with a warning. For a new site, `--title` replaces the imported title.
- **Without `--from`**: in an existing project, the scaffolder looks for a supported tool. If it finds one, it asks whether to import its settings. It never does this for Magidoc, and never with `--yes` or `--schema`. If it finds several, it names them: rerun with the `--from` you want.

The scaffolder warns when an imported schema file does not exist. At the end, it lists what it could not import, with what to do instead.

### Create a new site

Run the command from the folder that holds your current config, and name the new folder:

```shell
npm create graphql-markdown-docs@latest my-docs -- --from spectaql:./spectaql.yml
```

A new site takes **one** schema file. A glob such as `./schema/*.graphql` works when it matches a single file.

`--output` and `--dry-run` are not available for a new site: the site template sets the output folder. To get started with the new site, follow the steps the scaffolder prints at the end.

### Several schema files

In an existing project, several schema files are kept as a `schema:` list in `.graphqlrc`, and a glob is kept as it is.

All the files must be of the same kind. For a mix, such as a file and a URL, pass `--schema`.

## Request headers

Header values often hold secrets, so the scaffolder never copies them. Each header points to an environment variable instead:

```yaml title=".graphqlrc"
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

How the names are built:

- `GQLMD_HEADER_` followed by the header name in upper case, with `_` for any other character.
- If two headers end up with the same name, the second gets `_2`, such as `GQLMD_HEADER_X_API_KEY_2`.
- A value that is already an environment variable, such as `${API_TOKEN}`, is kept.

Headers are only imported when the schema comes from a URL. For a new Nuxt site, they go in the loader options of `generate-docs.ts` instead of `.graphqlrc`. For more, see [Schema loading](/docs/guides/schema-loading).

## From SpectaQL

```shell
npm create graphql-markdown-docs@latest -- --from spectaql --output docs/api
```

The scaffolder reads the first config it finds:

1. the path you give after `--from spectaql:`,
2. the YAML file named in your `spectaql` script,
3. `spectaql.yml`, `spectaql.yaml` or `config.yml`, if it has an `introspection` section.

Options in your `spectaql` script, such as `--schema-file` or `-H`, win over the YAML file, as they do in SpectaQL.

### Imported from SpectaQL

| SpectaQL                                                 | GraphQL-Markdown                                         |
| -------------------------------------------------------- | -------------------------------------------------------- |
| `introspection.schemaFile`, `introspectionFile` or `url` | `schema`                                                 |
| `introspection.headers` or `-H`                          | Loader headers, as [variables](#request-headers)         |
| `info.title`                                             | Site title, for a new site                               |
| `spectaql.targetDir`                                     | Suggested output folder                                  |
| `@spectaql` directive                                    | See [The `@spectaql` directive](#the-spectaql-directive) |

SpectaQL uses only one of `schemaFile`, `introspectionFile` and `url`. The scaffolder takes the first one set, in that order.

### Not imported from SpectaQL

- **Examples** from `metadataFile` or an example generator: see [Examples](/docs/guides/examples).
- **Hidden types** (`*DocumentedDefault`, `hideUnusedTypes`): use [`onlyDocDirective`](/docs/reference/settings#onlydocdirective) or [`skipDocDirective`](/docs/reference/settings#skipdocdirective).
- **Intro text** (`info.description`, `x-introItems`): write a page in your docs site.
- **`servers`**: list your endpoints on a page.
- **Logo, favicon and theme**: use your docs framework's theme settings.

### The `@spectaql` directive

SpectaQL lets you use `@spectaql(options: [...])` in a `.graphql` schema without defining it, because SpectaQL adds the definition itself. GraphQL-Markdown does not, so the schema fails to load with `Unknown directive "@spectaql"`.

When the scaffolder finds this case, it sets the `assumeValidSDL` loader option, which accepts the unknown directive. If you pass `--schema`, the imported loader options are dropped, so add this option yourself:

```yaml title=".graphqlrc"
schema: "./schema/api.graphql"
extensions:
  graphql-markdown:
    loaders:
      GraphQLFileLoader:
        module: "@graphql-tools/graphql-file-loader"
        options:
          assumeValidSDL: true
```

GraphQL-Markdown then ignores the directive. Check two things:

- **Hidden items are published.** Items marked `undocumented` now appear in the docs, and the scaffolder warns with their number. To hide them, mark them with your own directive, such as `@noDoc`, and list it in [`skipDocDirective`](/docs/reference/settings#skipdocdirective).
- **Examples are not shown.** To show the `example` and `examples` values, define the directive in your schema, see [Unknown directive](/docs/troubleshooting#unknown-directive-name), and use the [`@spectaql` example parser](/docs/guides/examples#advanced-options).

The scaffolder follows the `spectaqlDirective` settings of your config: it skips this check when `enable` is `false`, and looks for your `directiveName` instead of `spectaql`.

To hide `undocumented` items and show `example` values without editing your schema, use the [`@spectaql` hook recipe](/docs/customize/hooks#migrate-spectaqls-spectaql-directive).

### Convert a SpectaQL config by hand

This SpectaQL config:

```yaml title="spectaql.yml"
introspection:
  url: https://api.example.com/graphql
  headers:
    Authorization: Bearer abc123
info:
  title: Example API
```

becomes this `.graphqlrc`, with the `@graphql-tools/url-loader` package installed:

```yaml title=".graphqlrc"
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

## From Magidoc

```shell
npm create graphql-markdown-docs@latest -- --from magidoc --output docs/api
```

:::warning

A Magidoc config is JavaScript. To read it, the scaffolder runs `magidoc.mjs` (or the file you give). It asks you first, unless you pass `--yes`. Only do this in a project you trust.

:::

### Imported from Magidoc

| Magidoc                                    | GraphQL-Markdown                                 |
| ------------------------------------------ | ------------------------------------------------ |
| `introspection` of type `url`: `url`       | `schema`                                         |
| `introspection` of type `url`: `headers`   | Loader headers, as [variables](#request-headers) |
| `introspection` of type `sdl`: `paths`     | `schema`                                         |
| `introspection` of type `file`: `location` | `schema` (introspection JSON)                    |
| `website.options.appTitle`                 | Site title, for a new site                       |
| `website.output`                           | Suggested output folder                          |

### Not imported from Magidoc

- **`introspection` of type `raw` or `none`**: pass your schema with `--schema`.
- **Custom pages** (`website.options.pages`): write them as pages in your docs site.
- **Template and branding** (`website.template`): use your docs framework's theme settings.

### Convert a Magidoc config by hand

This Magidoc config:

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

becomes this `.graphqlrc`, with the `@graphql-tools/graphql-file-loader` package installed:

```yaml title=".graphqlrc"
schema: "./schema/*.graphql"
extensions:
  graphql-markdown:
    loaders:
      GraphQLFileLoader: "@graphql-tools/graphql-file-loader"
```

## From Redocly

```shell
npm create graphql-markdown-docs@latest -- --from redocly --output docs/api
```

The scaffolder reads `redocly.yaml`, or the file you give, as plain YAML. It runs nothing. Paths are relative to the folder of `redocly.yaml`.

### Imported from Redocly

| Redocly                                                               | GraphQL-Markdown           |
| --------------------------------------------------------------------- | -------------------------- |
| `apis.<name>.root`, when it is a `.graphql` file                      | `schema`                   |
| Without `apis`: the `.graphql` files in the project that define types | `schema`                   |
| `graphql.info.title`                                                  | Site title, for a new site |
| Folder of the schema file                                             | Suggested output folder    |

Without `apis`, files that only hold queries, mutations or fragments are skipped.

### Not imported from Redocly

- **Overview** (`graphql.info` description, contact, license): write a page in your docs site.
- **Sidebars** (`sidebars.yaml`): use your docs framework's sidebar settings.
- **Mock server, `servers` and Replay**: list your endpoints on a page.

:::tip

Redocly renders Markdown too. To keep your Redocly site, add GraphQL-Markdown with `--framework generic` and write the GraphQL pages into a folder of your Redocly content. That is why the scaffolder does not suggest removing Redocly.

:::

### Convert a Redocly config by hand

This `redocly.yaml`:

```yaml title="redocly.yaml"
apis:
  example:
    root: ./graphql/schema.graphql
graphql:
  info:
    title: Example API
```

becomes this `.graphqlrc`, next to `redocly.yaml`, with the `@graphql-tools/graphql-file-loader` package installed:

```yaml title=".graphqlrc"
schema: "./graphql/schema.graphql"
extensions:
  graphql-markdown:
    loaders:
      GraphQLFileLoader: "@graphql-tools/graphql-file-loader"
```

## From graphql-docs

```shell
npm create graphql-markdown-docs@latest -- --from graphql-docs --output docs/api
```

The scaffolder reads your project files as text, to see how they call the [graphql-docs](https://github.com/brettchalupa/graphql-docs) gem. It runs no Ruby.

It looks in the `Rakefile`, `lib/tasks/*.rake`, `.env`, the `Makefile`, `bin/` and your `package.json` scripts, or only in the file you give. It finds the schema file in any of these:

```ruby
GraphQLDocs.build(filename: "schema.graphql")
options[:filename] = "schema.graphql"
Rake::Task["graphql-docs:generate"].invoke("schema.graphql")
```

```shell
GRAPHQL_SCHEMA_FILE=schema.graphql
graphql-docs schema.graphql
```

Comments are skipped. Paths are relative to the project folder.

### Imported from graphql-docs

| graphql-docs                              | GraphQL-Markdown        |
| ----------------------------------------- | ----------------------- |
| `filename`, or the schema argument        | `schema`                |
| `output_dir` or `-o` (default `./output`) | Suggested output folder |

### Not imported from graphql-docs

- **A Ruby schema class** (`schema: MySchema`): export it to a `.graphql` file first, for example with graphql-ruby's `rake graphql:schema:idl` or `MySchema.to_definition`. Then pass the file with `--schema`.
- **Landing pages** (`landing_pages`): write them as pages in your docs site.
- **Templates** (`templates`, `renderer`, `classes`): use your docs framework's theme and layouts.
- **`base_url`**: pass `--site-base`.
- **The Rack app** (`GraphQLDocs::App`): not needed, GraphQL-Markdown builds static pages.

To remove the gem, the scaffolder prints `bundle remove graphql-docs`.

### Convert a graphql-docs task by hand

This Rake task:

```ruby title="Rakefile"
require "graphql-docs"

task :docs do
  GraphQLDocs.build(filename: "schema.graphql", output_dir: "./output")
end
```

becomes this `.graphqlrc`, with the `@graphql-tools/graphql-file-loader` package installed:

```yaml title=".graphqlrc"
schema: "./schema.graphql"
extensions:
  graphql-markdown:
    loaders:
      GraphQLFileLoader: "@graphql-tools/graphql-file-loader"
```
