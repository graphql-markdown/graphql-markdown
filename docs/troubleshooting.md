---
sidebar_position: 90
pagination_prev: null
pagination_next: null
description: Solutions for common GraphQL-Markdown issues including duplicate graphql modules, missing type definitions, and configuration problems.
keywords:
  - GraphQL-Markdown troubleshooting
  - common errors
  - debugging
  - graphql module errors
  - type definitions
---

import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";

# Troubleshooting

Fixes for common errors when generating documentation. Find your error message below, or see the end of the page for how to get help.

## Duplicate "graphql" modules cannot be used at the same time

Add a `resolutions` entry to your `package.json`:

```json title="package.json"
"resolutions":
{
  "graphql": "16.14.2"
}
```

## Unable to find any GraphQL type definitions

Try these solutions:

1. Change the temporary folder location:

```js
{
  tmpDir: "./.docusaurus";
}
```

1. Disable schema diff feature:

```js
{
  diffMethod: "NONE";
}
```

1. Check file permissions on the temporary directory

## Unknown directive "@name"

The schema uses a directive that it does not define, for example:

```text
Unknown directive "@spectaql".
```

Some tools add their directive definitions when they build, so a schema written for them can use the directive without defining it. SpectaQL does this for `@spectaql`. GraphQL-Markdown loads the schema as it is, so every directive must be defined.

Add the definition to one of your schema files. This is the recommended fix, because [`skipDocDirective`](/docs/reference/settings#skipdocdirective), [`onlyDocDirective`](/docs/reference/settings#onlydocdirective) and [directive examples](/docs/guides/examples) only work with defined directives. For `@spectaql`:

```graphql
directive @spectaql(
  options: [SpectaQLOption]
) on SCHEMA | SCALAR | OBJECT | FIELD_DEFINITION | ARGUMENT_DEFINITION | INTERFACE | UNION | ENUM | ENUM_VALUE | INPUT_OBJECT | INPUT_FIELD_DEFINITION

input SpectaQLOption {
  key: String!
  value: String!
}
```

The directive definition and the `SpectaQLOption` input then appear in your docs like the rest of the schema.

To load the schema without changing it, set the `assumeValidSDL` option on the loader instead. The directive is then ignored:

```yaml title=".graphqlrc"
schema: "./schema.graphql"
extensions:
  graphql-markdown:
    loaders:
      GraphQLFileLoader:
        module: "@graphql-tools/graphql-file-loader"
        options:
          assumeValidSDL: true
```

`assumeValidSDL` skips every SDL validation, so other mistakes in the schema are not reported either. When you migrate with [`--from spectaql`](/docs/guides/migrate#the-spectaql-directive), the scaffolder sets it for you.

## Schema loading issues

1. Ensure required loaders are installed:

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npm install @graphql-tools/url-loader @graphql-tools/json-file-loader
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm add @graphql-tools/url-loader @graphql-tools/json-file-loader
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn add @graphql-tools/url-loader @graphql-tools/json-file-loader
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bun add @graphql-tools/url-loader @graphql-tools/json-file-loader
```

</TabItem>
</Tabs>

1. Verify loader configuration:

```js
{
  loaders: {
    UrlLoader: "@graphql-tools/url-loader",
    JsonFileLoader: "@graphql-tools/json-file-loader"
  }
}
```

## "UrlLoader" does not exist in type "LoaderOption".ts

_Reported in [#2213](https://github.com/graphql-markdown/graphql-markdown/issues/2213)._

```text
Object literal may only specify known properties, and 'UrlLoader' does not exist in type 'LoaderOption'.ts(2353)
core.d.ts(128, 3): The expected type comes from property 'loaders' which is declared here on type 'ConfigOptions'
```

Cast the `loaders` as `LoaderOption`:

```ts
loaders: {
  UrlLoader: {
    module: "@graphql-tools/url-loader",
    options: {
      headers: {
        Authorization: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
      },
    },
  },
} as LoaderOption,
```

## Memory issues during generation

For large schemas, increase the Node.js memory limit:

```shell
NODE_OPTIONS=--max-old-space-size=4096 npx docusaurus graphql-to-doc
```

## Getting help

If you're still having issues:

1. Check the [GitHub issues](https://github.com/graphql-markdown/graphql-markdown/issues)
2. File a new issue with:
   - Your configuration
   - Schema size/complexity
   - Error messages
   - Node.js and package versions
