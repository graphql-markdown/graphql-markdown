---
sidebar_position: 10
description: Learn how to configure GraphQL-Markdown using GraphQL Config, Docusaurus plugin options, or CLI arguments. Supports multiple frameworks.
keywords:
  - GraphQL-Markdown configuration
  - GraphQL Config
  - Docusaurus plugin
  - MDX settings
  - schema configuration
---

# Configuration

GraphQL-Markdown reads its settings from a GraphQL Config file, from framework options such as the Docusaurus plugin, and from CLI flags. Later sources take precedence over earlier ones.

## GraphQL Config

[GraphQL Config](https://the-guild.dev/graphql/config/docs/user/usage) is the recommended way to configure GraphQL-Markdown on every framework. It supports several file formats.

This `.graphqlrc` file sets a remote schema, the Hugo formatter, and loader options:

```yaml title=".graphqlrc"
schema: "https://graphql.anilist.co/"
extensions:
  graphql-markdown:
    linkRoot: "/examples/default"
    baseURL: "."
    homepage: "data/anilist.md"
    formatter: "@graphql-markdown/formatters/hugo"
    loaders:
      UrlLoader:
        module: "@graphql-tools/url-loader"
        options:
          method: "POST"
    printTypeOptions:
      deprecated: "group"
```

For supported formatter presets, see [Other frameworks](/docs/guides/other-frameworks).

For Docusaurus plugin options and site settings, see the [Docusaurus guide](/docs/guides/docusaurus#configuration).

## Configuration lifecycle

GraphQL-Markdown reads these sources in order. Later sources override earlier ones:

1. **Default configuration**: Built-in default settings
2. **GraphQL Config file** (`.graphqlrc`): Framework-agnostic project settings
3. **Framework-specific configuration**: for example, Docusaurus plugin settings
4. **CLI flags**: Command-line arguments override all other settings

CLI flags let you override settings temporarily without editing your configuration files.

To see the merged result, run `gqlmd config show`, or `npx docusaurus graphql-to-doc --print-config` with Docusaurus (see [`gqlmd config show`](/docs/reference/settings#gqlmd-config-show) and [`--print-config`](/docs/reference/settings#--print-config)).

**Current limitations:**

- Single schema only, no schema stitching
- `include`, `exclude` and `documents` are not supported
- `schema` accepts a glob pattern such as `./schema/*.graphql`, if a matching loader is configured (see [schema loading](/docs/guides/schema-loading))
- `schema` accepts a list of paths or URLs, merged into one schema. If any entry in the list carries options (for example a URL with `headers`), only the first entry is used and a warning says how many were ignored
