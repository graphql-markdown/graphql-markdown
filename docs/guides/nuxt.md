---
sidebar_position: 20
description: Build a standalone GraphQL API reference site with the @graphql-markdown/nuxt-theme layer — one page per type, or a single-page, three-column reference — scaffolded in one command.
keywords:
  - GraphQL-Markdown Nuxt
  - Nuxt layer
  - Nuxt Content
  - Nuxt UI
  - create-graphql-markdown-docs
  - standalone GraphQL documentation
  - single-page API reference
  - three-column API reference
---

import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";

# Nuxt theme

`@graphql-markdown/nuxt-theme` is a [Nuxt layer](https://nuxt.com/docs/guide/going-further/layers) that turns a GraphQL schema into a complete, standalone API reference site. You don't need an existing documentation framework.

The layer generates the pages and provides navigation, search, and a two-pane layout: descriptions on the left, schema definitions and examples on the right. It shows your API as one page per type, or as a [single scrollable page](#single-page-reference).

See it live in the [Nuxt demo](https://graphql-markdown.dev/demo-nuxt/api-reference/), a single-page reference built with this layer. On top of the layer, the demo adds its own branding, example variables and responses, and a deprecation callout.

Extend it from your own Nuxt project instead of building on the CLI's raw Markdown output. This is the recommended path for a [Nuxt](https://nuxt.com) stack; see [Integration with frameworks](/docs/guides/other-frameworks) for the others.

## Fastest path: the scaffolding CLI

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npm create graphql-markdown-docs@latest
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm create graphql-markdown-docs
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn create graphql-markdown-docs
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bun create graphql-markdown-docs
```

</TabItem>
</Tabs>

It asks a few questions (project directory, schema source, package manager, optional title and color) and produces a ready-to-run project. See [Getting started](/docs/get-started#create-a-new-site) for the full prompt and flag reference, including non-interactive usage, or the [`create-graphql-markdown-docs` README](https://github.com/graphql-markdown/graphql-markdown/tree/main/packages/create-graphql-markdown-docs).

## Extending the layer directly

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npm install @graphql-markdown/nuxt-theme
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm add @graphql-markdown/nuxt-theme
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn add @graphql-markdown/nuxt-theme
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bun add @graphql-markdown/nuxt-theme
```

</TabItem>
</Tabs>

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  extends: ["@graphql-markdown/nuxt-theme"],
});
```

Two files are required in your own project — not inherited from the layer:

```ts
// content.config.ts
import { defineContentConfig, defineCollection } from "@nuxt/content";

export default defineContentConfig({
  collections: {
    content: defineCollection({
      type: "page",
      source: "api-reference/**/*.md",
    }),
  },
});
```

```ts
// generate-docs.ts
import { createGenerateDocs } from "@graphql-markdown/nuxt-theme/generate";

export const generate = createGenerateDocs({
  schema: "./schema/your-schema.graphql",
});
```

`content.config.ts` has to live in your own project. Nuxt Content scopes each layer's `content.config.ts` to that layer's directory, so a collection declared only in the theme would never see the files your project generates.

`generate-docs.ts` is invoked automatically by the layer's Nuxt module, before Nuxt Content indexes the directory. So `npm run dev`, `generate` and `build` all work from a fresh clone with nothing generated yet. You don't need a `build:before` hook of your own.

### Passing schema loading options

`createGenerateDocs` accepts the same `printTypeOptions`, `decorators`, and `loaders` you'd pass to [`runGraphQLMarkdown`](/docs/guides/additional-schema). The schema can be a local file, a URL, or anything a [graphql-tools loader](https://github.com/ardatan/graphql-tools/tree/master/packages/loaders) can read:

```ts
export const generate = createGenerateDocs({
  schema: "https://api.example.com/graphql",
  loaders: { UrlLoader: "@graphql-tools/url-loader" },
});
```

## Reload on schema changes

In `nuxt dev`, the layer regenerates the pages when the schema changes. Nuxt does not restart. A remote schema is polled, see [remote schemas](/docs/guides/watch-mode#remote-schemas).

Editing a JS or TS config, formatter or loader module restarts Nuxt.

The `watch` entry for the schema in `nuxt.config.ts` is no longer needed. You can remove it.

To generate once instead, turn the watcher off:

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  extends: ["@graphql-markdown/nuxt-theme"],
  gqlmdGenerate: { watch: false },
});
```

For several schemas, combine the generators:

```ts title="generate-docs.ts"
import {
  combineGenerateDocs,
  createGenerateDocs,
} from "@graphql-markdown/nuxt-theme/generate";

const generateA = createGenerateDocs({
  schema: "./a.graphql",
  baseURL: "api-reference/a",
});
const generateB = createGenerateDocs({
  schema: "./b.graphql",
  baseURL: "api-reference/b",
});

export const generate = combineGenerateDocs(generateA, generateB);
```

See [Watch mode](/docs/guides/watch-mode) for how changes are detected.

## Single-page reference

To show the whole API on one scrollable page, set `printTypeOptions.hierarchy` to `"flat"`:

```ts
// generate-docs.ts
import { createGenerateDocs } from "@graphql-markdown/nuxt-theme/generate";

export const generate = createGenerateDocs({
  schema: "./schema/your-schema.graphql",
  printTypeOptions: { hierarchy: "flat" },
});
```

The page is served at the base route, for example `/api-reference`, and has three columns:

- **Sidebar**: links to each entry, grouped into Queries, Mutations, Subscriptions, Types, and Directives. Empty groups are hidden.
- **Description**: the entry's description, arguments, and fields.
- **Code**: the entry's SDL definition, with a copy button.

The code column shows more tabs when your generated pages have the matching sections:

- **Example**, when you configure [examples](/docs/guides/examples).
- **Variables** and **Response**, when an operation has an `Example Variables` or `Example Response` section, for example one added by a [decorator](/docs/customize/decorators).

You don't need another setting or route. The layer detects the flat hierarchy from the generated files and replaces the one-page-per-type view. Old per-type links, such as `/api-reference/user`, redirect to that entry on the single page.

To go back to one page per type, use the `"api"` or `"entity"` [hierarchy](/docs/reference/settings#printtypeoptions).

:::tip

The single page renders and syntax-highlights every definition and example at once, so it works best for small and medium schemas. For a schema with hundreds of types, use one page per type.

:::

## Customizing

- **Config and CSS** — site title, GitHub link, Shiki theme, and a set of `--gqlmd-*` CSS custom properties for badge/callout/sidebar styling. No file copying, survives layer upgrades.
- **Swizzling** — for changes config can't reach (different markup, a different component entirely), eject a single component into your own project with the bundled `gqlmd-swizzle` CLI. The ejected copy is version-stamped so you can tell when it's drifted from a newer layer release.

Both are documented in full, with every config key and CSS property listed, in [`@graphql-markdown/nuxt-theme`'s own README](https://github.com/graphql-markdown/graphql-markdown/tree/main/packages/nuxt-theme).

### Change badges

With the [schema changelog](/docs/guides/schema-changelog) badges enabled, the sidebar shows a solid `new` (green) or `updated` (blue) badge next to each type or operation page that has one, in both the one-page-per-type navigation and the [single-page reference](#single-page-reference). A leaf shows one badge, so `deprecated` wins over a change badge. Group headers carry no badge. Badges on members (fields, arguments) appear in the page only. To recolor them, override `--gqlmd-badge-new-*` and `--gqlmd-badge-updated-*` (see the package README); the reference page and sidebar badges follow Nuxt UI's `success` and `info` colors.

## Heading links

The theme turns off the automatic link on level 4 headings (`####`). The generated pages write fields and values as level 4 headings that already contain a link, and a second link around them causes hydration warnings. Other heading levels keep Nuxt Content's defaults.

This also applies to your own Markdown pages. Their level 4 headings keep their id, so addresses ending in `#heading` still work.

To get the links back:

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  extends: ["@graphql-markdown/nuxt-theme"],
  content: { renderer: { anchorLinks: { h4: true } } },
});
```

This also brings back the links inside links, and the hydration warnings, on reference pages. Prefer `{ h4: true }` to `anchorLinks: true`, which turns links on for every heading level.

## What's fixed, not configurable, in this version

- The content collection is always named `content`, and generated pages always live under `api-reference/`, because the navigation and search UI assume this path.
- Multiple schemas on one site aren't supported by the navigation yet, even though `generate-docs.ts` can call `createGenerateDocs` more than once.
- The reference page's code-column extraction assumes graphql-markdown's default section/heading structure — unusual `decorators`/`customSections` positions can render into the wrong place.
