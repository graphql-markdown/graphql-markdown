---
sidebar_position: 10
pagination_next: try-it
hide_table_of_contents: true
description: Generate a standalone GraphQL API reference site (multi-page or single-page, with Nuxt) or Markdown and MDX documentation for Docusaurus, Hugo, MkDocs, DocFX, mdBook, and other frameworks.
keywords:
  - GraphQL
  - documentation generator
  - MDX
  - Docusaurus
  - API documentation
  - schema documentation
---

import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";

# Introduction

GraphQL-Markdown turns a GraphQL schema into API documentation in two ways:

- **A standalone API reference site.** Scaffold a complete site in one command with the [Nuxt theme](/docs/guides/nuxt). It shows one page per type, or the whole API as a [single three-column page](/docs/guides/nuxt#single-page-reference). You can also scaffold a Docusaurus site.
- **Markdown and MDX for your docs framework.** Add the official [Docusaurus integration](/docs/guides/docusaurus) to an existing site, or use the CLI with [formatter presets](/docs/guides/other-frameworks#supported-formatters) for Hugo, MkDocs, DocFX, mdBook, and other ecosystems.

To see the output first, browse the [live demos](/docs/try-it) for each framework.

## Why GraphQL Markdown?

Managing API documentation can be time-consuming and prone to becoming outdated. This package solves these challenges by:

- Automatically generating documentation from your schema
- Keeping documentation in sync with your API
- Providing a consistent documentation structure
- Integrating with Docusaurus, Nuxt, and supported formatter-based documentation ecosystems

## Features

- [Standalone API reference site](/docs/guides/nuxt) with the Nuxt theme, multi-page or single-page
- [Easy set up](/docs/get-started) and customizable output
- Full [cross-linking between types](/docs/how-it-works#output) with visual relationship hierarchy
- MDX output fully customizable using your own components, through a [custom formatter](/docs/customize/custom-formatter)
- Extensible [lifecycle hooks](/docs/customize/hooks) and events system
- [Decorators](/docs/customize/decorators) that add sections, badges or text to any node of the schema
- Any [schema loader](/docs/guides/schema-loading) compatible with `@graphql-tools/load` — SDL files, remote endpoints, or code-first TS/JS schemas
- [Multiple schemas](/docs/guides/additional-schema) in one project
- [Group types into categories](/docs/guides/group-by-directive) using directives
- [Namespaced operations](/docs/guides/namespaced-operations) (nested query/mutation/subscription objects)
- [Custom root types](/docs/guides/custom-root-types) for Query, Mutation and Subscription
- [Markdown copies](/docs/guides/markdown-copies) of every page, for readers and LLM agents
- [Output adapters](/docs/customize/output-adapter) to write the docs somewhere other than the filesystem, such as an object store
- [GraphQL Config](/docs/reference/configuration) support

## Quick install

<Tabs groupId="setup">
<TabItem value="scaffolder" label="New site" default>

The recommended start is the scaffolder, which creates a **new site** (Nuxt by default, or Docusaurus):

```bash
npm create graphql-markdown-docs@latest
```

See [Getting started](/docs/get-started#create-a-new-site) for the prompts and flags, and [Nuxt Theme](/docs/guides/nuxt) for the Nuxt layer it uses.

</TabItem>
<TabItem value="docusaurus" label="Existing Docusaurus site">

To add to an **existing Docusaurus** site instead:

```bash
npm install @graphql-markdown/docusaurus graphql
```

See the [Docusaurus guide](/docs/guides/docusaurus) for the plugin options.

</TabItem>
<TabItem value="formatters" label="Other frameworks">

For **formatter-based setups** (Hugo, MkDocs, DocFX, mdBook, Astro, Next.js, etc.):

```bash
npm install @graphql-markdown/cli @graphql-markdown/formatters graphql
```

</TabItem>
</Tabs>

For the full list of supported formatter presets, see [Integration with Frameworks](/docs/guides/other-frameworks).
