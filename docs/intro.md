---
sidebar_position: 10
pagination_next: try-it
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
import { PathCard, PathCards } from "@site/src/components/PathCard";

# Introduction

GraphQL-Markdown turns a GraphQL schema into API documentation. Regenerate it whenever the schema changes, and the docs stay in sync with your API.

There are two ways to use it:

<PathCards>
<PathCard title="A guided first run" to="/docs/tutorial" cta="Start the tutorial">

New here? Scaffold a Nuxt site, group types with a directive, and add examples, step by step.

</PathCard>
<PathCard title="A standalone API reference site" to="/docs/get-started#create-a-new-site" cta="Create a site">

Scaffold a complete site in one command with the [Nuxt theme](/docs/guides/nuxt): one page per type, or the whole API on a [single three-column page](/docs/guides/nuxt#single-page-reference). Docusaurus is also available.

</PathCard>
<PathCard title="Markdown and MDX for your docs" to="/docs/guides/other-frameworks" cta="Add to your docs">

Add the [Docusaurus integration](/docs/guides/docusaurus) to an existing site, or generate pages for Hugo, MkDocs, DocFX, mdBook, and other frameworks with the [formatter presets](/docs/guides/other-frameworks#supported-formatters).

</PathCard>
</PathCards>

To see the output first, browse the [live demos](/docs/try-it) for each framework.

## Features

### Output

- [Standalone API reference site](/docs/guides/nuxt): a Nuxt site with one page per type, or the whole API on a single page.
- [Cross-linking between types](/docs/explanation/how-it-works#output): each page links to the types it uses, with a visual relationship hierarchy.
- [Markdown copies](/docs/guides/markdown-copies): a plain Markdown copy of every page, for readers and LLM agents.
- [Output adapters](/docs/customize/output-adapter): write the docs somewhere other than the filesystem, such as an object store.

### Schema

- [Schema loaders](/docs/guides/schema-loading): any loader compatible with `@graphql-tools/load`, for SDL files, remote endpoints, or code-first TS/JS schemas.
- [Multiple schemas](/docs/guides/additional-schema): document several APIs from one project.
- [Categories](/docs/guides/group-by-directive): group types and operations with directives.
- [Namespaced operations](/docs/guides/namespaced-operations): nested query, mutation, and subscription objects.
- [Custom root types](/docs/guides/custom-root-types): your own names for Query, Mutation, and Subscription.
- [Migration](/docs/guides/migrate): import the schema settings of SpectaQL or Magidoc in one command.

### Customize

- [Configuration](/docs/reference/configuration): settings in GraphQL Config, Docusaurus plugin options, or CLI arguments.
- [Custom formatter](/docs/reference/formatter): render the MDX with your own components.
- [Lifecycle hooks](/docs/customize/hooks): run your own code at each step of the generation, with hooks and events.
- [Decorators](/docs/customize/decorators): add sections, badges, or text to any node of the schema.

## Quick install

<Tabs groupId="setup">
<TabItem value="scaffolder" label="New site" default>

The scaffolder creates a **new site**, with Nuxt by default or Docusaurus:

```bash
npm create graphql-markdown-docs@latest
```

See [Getting started](/docs/get-started#create-a-new-site) for the prompts and flags.

</TabItem>
<TabItem value="docusaurus" label="Docusaurus">

To add to an **existing Docusaurus** site:

```bash
npm install @graphql-markdown/docusaurus graphql
```

See the [Docusaurus guide](/docs/guides/docusaurus) for the plugin options.

</TabItem>
<TabItem value="formatters" label="Other">

For Hugo, MkDocs, DocFX, mdBook, Astro, Next.js, and other frameworks:

```bash
npm install @graphql-markdown/cli @graphql-markdown/formatters graphql
```

See [Integration with frameworks](/docs/guides/other-frameworks) for the presets and their configuration.

</TabItem>
</Tabs>
