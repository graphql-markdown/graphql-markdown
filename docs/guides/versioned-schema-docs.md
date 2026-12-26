---
sidebar_position: 45
pagination_prev: null
pagination_next: null
description: Publish versioned GraphQL schema documentation. Freeze old schema versions with Docusaurus versioning, serve multiple live schemas (v1 and v2 APIs) side by side, and adapt the setup to other frameworks.
keywords:
  - versioned documentation
  - schema versions
  - Docusaurus versioning
  - multiple APIs
  - v1 v2 schema
---

import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";

# Versioned schema docs

There are two different needs behind "versioned" schema documentation, and they call for different setups:

- **Frozen versions**: keep the documentation of past schema releases available, unchanged, next to the current one. Use your framework's versioning feature (see [Docusaurus versioning](#docusaurus-versioning)).
- **Multiple live schemas**: serve several APIs at the same time (for example a `v1` and a `v2` API that both evolve). Run one generator instance per schema (see [Multiple live schemas](#multiple-live-schemas-v1-and-v2-apis-both-served)).

## Docusaurus versioning

Generate the documentation of your current schema as usual, then freeze it with the Docusaurus [docs versioning](https://docusaurus.io/docs/versioning) feature:

1. Generate the docs into your regular docs folder (the plugin's `rootPath`/`baseURL`), as described in [Docusaurus recipes](/docs/guides/docusaurus).
2. Take a snapshot of that folder:

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npm run docusaurus docs:version 1.0
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm docusaurus docs:version 1.0
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn docusaurus docs:version 1.0
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bun run docusaurus docs:version 1.0
```

</TabItem>
</Tabs>

This copies the generated pages into `versioned_docs/version-1.0/` and records the version in `versions.json`. Docusaurus then serves the latest released version at `/docs/...` and the current ("next") version at `/docs/next/...`. Add a `docsVersionDropdown` item to `themeConfig.navbar.items` to get a version dropdown in the navbar.

Keep a **single plugin instance** pointing at the current schema and the regular docs folder. Frozen versions are **not** regenerated: they are plain MDX snapshots, so they stay valid even when the schema moves on. When you release a new schema version, regenerate the current docs and take a new snapshot.

:::warning

Do **not** generate directly into `versioned_docs/`. Never point the plugin's `rootPath` at a versioned folder: `versioned_docs/` is managed by `docusaurus docs:version` snapshots, and regenerating into it would corrupt frozen versions and break the versioning metadata.

:::

## Multiple live schemas (v1 and v2 APIs both served)

If several versions of your API are live at the same time and each gets its own generated documentation, set up one generator instance per schema, each with its own `rootPath`/`baseURL`.

With the Docusaurus plugin, declare one instance per schema with a unique `id`:

```js title="docusaurus.config.js"
plugins: [
  [
    "@graphql-markdown/docusaurus",
    /** @type {import('@graphql-markdown/types').ConfigOptions} */
    {
      // highlight-next-line
      id: "v1",
      schema: "./schema/v1.graphql",
      rootPath: "./docs", // docs will be generated under './docs/v1' (rootPath/baseURL)
      baseURL: "v1",
      homepage: "./docs/v1.md",
      loaders: {
        GraphQLFileLoader: "@graphql-tools/graphql-file-loader",
      },
    },
  ],
  [
    "@graphql-markdown/docusaurus",
    /** @type {import('@graphql-markdown/types').ConfigOptions} */
    {
      // highlight-next-line
      id: "v2",
      schema: "./schema/v2.graphql",
      rootPath: "./docs", // docs will be generated under './docs/v2' (rootPath/baseURL)
      baseURL: "v2",
      homepage: "./docs/v2.md",
      loaders: {
        GraphQLFileLoader: "@graphql-tools/graphql-file-loader",
      },
    },
  ],
],
```

Each instance gets its own command, e.g. `npm run docusaurus graphql-to-doc:v1` and `npm run docusaurus graphql-to-doc:v2`. See [Multiple schemas (Docusaurus plugin instances)](/docs/guides/docusaurus#multiple-schemas-docusaurus-plugin-instances) for the full recipe.

With the CLI, define one [GraphQL Config project](/docs/guides/additional-schema#graphql-config) per schema (`v1`, `v2`) and run `npx gqlmd graphql-to-doc:v1`, `npx gqlmd graphql-to-doc:v2`.

:::note

This setup is independent from Docusaurus versioning: each live schema is generated continuously, so do not snapshot them with `docusaurus docs:version` unless you also want to freeze them.

:::

## Other frameworks (Starlight, Fumadocs, Nuxt Content)

Frameworks other than Docusaurus have no `docs:version` equivalent to snapshot generated folders. The pattern is one folder per version, generated as separate projects:

```yaml title=".graphqlrc"
projects:
  # highlight-next-line
  v1:
    schema: "./schema/v1.graphql"
    extensions:
      graphql-markdown:
        rootPath: "./docs"
        baseURL: "v1" # pages generated under './docs/v1'
        homepage: "./docs/v1.md"
  # highlight-next-line
  v2:
    schema: "./schema/v2.graphql"
    extensions:
      graphql-markdown:
        rootPath: "./docs"
        baseURL: "v2" # pages generated under './docs/v2'
        homepage: "./docs/v2.md"
```

Then wire each folder into the framework's sidebar or navigation manually (for example one sidebar section per version in Starlight or Fumadocs, or one navigation entry per version in Nuxt Content). To freeze an old version, stop regenerating its project and keep the folder as is.

See [Integration with frameworks](/docs/guides/other-frameworks) for the formatter presets.

## Cross-linking between versions

Generated pages link within their own version through `baseURL`, so links stay correct inside each folder. To link across versions, use plain absolute links in your custom pages (homepages, guides):

```markdown title="docs/v2.md"
---
title: v2 Schema
---

This is the current API. Looking for the previous version? See the [v1 schema](/docs/v1/homepage).
```

Keep cross-version links in hand-written pages rather than in the generated docs: regenerated pages would overwrite manual edits. In Docusaurus, the version dropdown handles navigation between frozen versions automatically.
