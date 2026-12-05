---
sidebar_position: 30
description: Customize GraphQL-Markdown with lifecycle hooks. Examples for modifying output, adding custom processing, and integrating with build pipelines.
keywords:
  - GraphQL-Markdown hooks
  - lifecycle events
  - custom processing
  - build integration
  - documentation hooks
---

# Hooks recipes

Use hooks to change the output or add custom processing at specific points of the generation. This page lists the available [hooks](/api/category/events) and examples of their usage. Hooks are part of the [documentation frameworks integration](/docs/guides/other-frameworks) API.

## Available hooks

GraphQL-Markdown provides lifecycle hooks for customizing the documentation generation process.

### Generation hooks

| Hook                              | Description                                                                                                                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `afterConfigBuildHook`            | Called once after the final configuration is resolved, before schema loading — can inspect or override resolved options (except `formatter` and `loggerModule`, which are already applied by this point) |
| `beforeLoadSchemaHook`            | Called before loading the GraphQL schema                                                                                                                                                                 |
| `afterLoadSchemaHook`             | Called after loading the GraphQL schema                                                                                                                                                                  |
| `beforeCheckDiffHook`             | Called before checking schema differences                                                                                                                                                                |
| `afterCheckDiffHook`              | Called after checking schema differences                                                                                                                                                                 |
| `beforeRenderRootTypesHook`       | Called before rendering root types                                                                                                                                                                       |
| `afterRenderRootTypesHook`        | Called after rendering root types                                                                                                                                                                        |
| `beforeRenderHomepageHook`        | Called before rendering the homepage                                                                                                                                                                     |
| `afterRenderHomepageHook`         | Called after rendering the homepage                                                                                                                                                                      |
| `beforeRenderTypeEntitiesHook`    | Called before rendering each type or operation page — receives the type in `event.data.type`; call `event.preventDefault()` to skip the page                                                             |
| `afterRenderTypeEntitiesHook`     | Called after rendering type entities                                                                                                                                                                     |
| `beforeGenerateIndexMetafileHook` | Called before generating index metafiles                                                                                                                                                                 |
| `afterGenerateIndexMetafileHook`  | Called after generating index metafiles                                                                                                                                                                  |
| `afterRenderFilesHook`            | Called once after all pages have been written — receives the full pages collection                                                                                                                       |

### Printer hooks

| Hook                        | Description                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `beforePrintCodeHook`       | Called before generating code blocks — can modify options or prevent default generation |
| `afterPrintCodeHook`        | Called after generating code blocks — can modify the generated output                   |
| `beforePrintTypeHook`       | Called before generating type documentation — can modify options or prevent default     |
| `afterPrintTypeHook`        | Called after generating type documentation — can modify the generated output            |
| `beforeComposePageTypeHook` | Called before composing type page sections — can reorder, remove, or inject sections    |

All hooks receive an `event` object with a `data` property containing context-specific information. Printer hooks also have an `output` property that can be modified.

For `beforeComposePageTypeHook`, `event.output` is the ordered list of section keys to render, and `event.data.sections` is the section content map.

## Using hooks with Docusaurus

See [Docusaurus recipes](/docs/guides/docusaurus#using-hooks-with-docusaurus) for extending the default Docusaurus MDX module with custom hooks.

## Generate index.md files

You can use this hook to generate `index.md` files.

```md
---
title: "Unions"
---

- [ActivityUnion](./activity-union.mdx)
- [LikeableUnion](./likeable-union.mdx)
- [NotificationUnion](./notification-union.mdx)
```

Declare the custom module in GraphQL-Markdown configuration `formatter: "./custom-mdx.mjs"`.

```js title="custom-mdx.mjs"
import { join, dirname, resolve, basename } from "node:path";
import { appendFile } from "node:fs/promises";

import {
  ensureDir,
  fileExists,
  saveFile,
  startCase,
} from "@graphql-markdown/utils";

const INDEX_MD = "index.md";

/**
 * Hook that generates an index metadata file for a category directory.
 *
 * This hook is executed before generating index metadata files.
 * It checks if an index.md file exists in the specified directory.
 * If not, it creates one with a title derived from the category name.
 */
const beforeGenerateIndexMetafileHook = async (event) => {
  const { dirPath, category } = event.data;
  const filePath = join(dirPath, INDEX_MD);

  if (await fileExists(filePath)) {
    return;
  }

  const label = startCase(category);
  const content = `---\ntitle: "${label}"\n---\n\n`;
  await ensureDir(dirPath);
  await saveFile(filePath, content);
};

/**
 * Hook that appends a link to the entity's page in the index file after rendering type entities.
 *
 * This hook is triggered after a GraphQL type entity is rendered.
 * It checks if an index file exists in the same directory as the
 * rendered entity, and if so, appends a markdown link to the entity's page.
 */
const afterRenderTypeEntitiesHook = async (event) => {
  const { filePath, name } = event.data;
  const indexFilePath = resolve(dirname(filePath), INDEX_MD);
  const pageFileName = basename(filePath);
  if (await fileExists(indexFilePath)) {
    const entryLine = `- [${name}](./${pageFileName})\n`;
    await appendFile(indexFilePath, entryLine);
  }
};

export { beforeGenerateIndexMetafileHook, afterRenderTypeEntitiesHook };
```

## Display response types for operations

You can use this hook to automatically add the response type's SDL (Schema Definition Language) after each GraphQL operation (query, mutation, subscription).

This is useful when you want your documentation to show not just the operation signature but also the structure of the data it returns.

**Before (default output):**

```graphql
query user(id: ID!): User
```

**After (with hook):**

The hook appends a "Response Type" section after the operation's code block:

```graphql
query user(id: ID!): User
```

**Response Type**

```graphql
type User {
  id: ID!
  name: String!
  email: String
  posts: [Post!]!
}
```

Declare the custom module in GraphQL-Markdown configuration `formatter: "./custom-mdx.mjs"`.

```js title="custom-mdx.mjs"
import {
  isOperation,
  isScalarType,
  getNamedType,
} from "@graphql-markdown/graphql";
import { Printer } from "@graphql-markdown/printer-legacy";

/**
 * Hook that adds the response type's SDL after operation code blocks.
 *
 * This hook is executed after generating the code block for a GraphQL type.
 * For operations (queries, mutations, subscriptions), it appends a second
 * code block showing the structure of the return type.
 */
const afterPrintCodeHook = async (event) => {
  const { type, options } = event.data;

  // Only process operations (types with a `type` property for return type)
  if (!isOperation(type)) {
    return;
  }

  // Get the unwrapped return type (removes NonNull and List wrappers)
  const returnType = getNamedType(type.type);
  if (!returnType) {
    return;
  }

  // Skip scalar types - they don't need expanded documentation
  if (isScalarType(returnType)) {
    return;
  }

  // Generate the SDL code block for the return type
  const returnTypeCode = Printer.printCode(returnType, options);

  if (returnTypeCode) {
    event.output = `${event.output}\n\n### Response Type\n\n${returnTypeCode}`;
  }
};

export { afterPrintCodeHook };
```

You can customize the heading level or text by changing `### Response Type` to match your documentation style. The `getNamedType` function from `@graphql-markdown/graphql` unwraps GraphQL type wrappers like `NonNull` and `List`: for example, `[User!]!` becomes `User`.

:::tip

The same result can be expressed as a [decorator](/docs/customize/decorators#response-type-for-operations) instead of a hook, with no need for a custom `formatter` module. Reach for a decorator when the content just needs to be placed via `position`; reach for this hook when you need to intercept `printCode`'s raw output directly.

:::

## Link entities in deprecation reasons

Turn schema type names written as inline code in a `@deprecated` reason into links to their pages.

**Before (default output):**

```graphql
type Project {
  status: String
    @deprecated(reason: "Replaced by the `ProjectStatus` enum on status.")
}
```

**After (with hook):**

```md
Replaced by the [`ProjectStatus`](/docs/graphql/types/enums/project-status.mdx) enum on status.
```

Declare the custom module in GraphQL-Markdown configuration `formatter: "./custom-mdx.mjs"`.

:::info

With the Nuxt theme, import the theme formatter instead: `import * as preset from "@graphql-markdown/nuxt-theme/formatter";`, and pass the module path with the `formatter` option of `createGenerateDocs` in `generate-docs.ts`: `formatter: new URL("./custom-mdx.mjs", import.meta.url).href`.

:::

```js title="custom-mdx.mjs"
// Replace with the preset of your framework, e.g. "@graphql-markdown/formatters/starlight"
import * as preset from "@graphql-markdown/formatters/docusaurus";
import { toLink } from "@graphql-markdown/printer-legacy";

// Pages render concurrently, so this may hold another page's options: only read
// settings shared by every page (schema, basePath, hierarchy, groups, deprecated, formatMDXLink).
let printOptions;

/**
 * Hook that captures the resolved print options before each page is printed.
 */
const beforePrintTypeHook = (event) => {
  printOptions = event.data.options;
};

/**
 * Replaces inline code names matching a schema type with a link to its page.
 */
const linkEntities = (text) => {
  const schema = printOptions?.schema;
  const rootTypes = [
    schema?.getQueryType(),
    schema?.getMutationType(),
    schema?.getSubscriptionType(),
  ];

  return text.replaceAll(/`([_A-Za-z][_0-9A-Za-z]*)`/g, (match, name) => {
    const type = schema?.getType(name);
    if (!type || name.startsWith("__") || rootTypes.includes(type)) {
      return match;
    }
    const { url } = toLink(type, name, undefined, printOptions);
    return url === "#" ? match : `[\`${name}\`](${url})`;
  });
};

/**
 * Formatter override that links entities in deprecation admonitions, whatever the title case.
 */
const formatMDXAdmonition = (admonition, meta) => {
  const text =
    admonition.title?.toLowerCase() === "deprecated" && admonition.text
      ? linkEntities(admonition.text)
      : admonition.text;
  return preset.formatMDXAdmonition({ ...admonition, text }, meta);
};

// Drop the preset factory, otherwise it takes precedence over the overrides
const { createMDXFormatter, default: _default, ...formatter } = preset;

export default { ...formatter, beforePrintTypeHook, formatMDXAdmonition };
```

How it works:

- `beforePrintTypeHook` captures the resolved print options before each page. It is used rather than `afterConfigBuildHook` because that hook only exposes the raw `baseURL`, so you would have to rebuild the link rules yourself (`linkRoot`, `hierarchy` layouts, `groupByDirective` and deprecated folders, the preset's `formatMDXLink`). The print options carry all of that already resolved, plus the `schema`.
- `toLink` from `@graphql-markdown/printer-legacy` builds the same URL as the generated pages, for every `hierarchy`.
- The `formatMDXAdmonition` override runs after the reason has been escaped by `escapeMDX`, so the Markdown link is kept as-is.
- The title check is case-insensitive, so decorator notices titled "Deprecated" (for example a `@deprecatedType` directive rendered with a decorator) are linked too.
- Names that are not schema types, root operation types (they have no page), introspection types (`__Type`, …), and types hidden by `skipDocDirective`/`onlyDocDirective` (for those `toLink` returns `#`) stay as inline code.
- Pages render concurrently, so the captured variable may hold another page's options. Only rely on settings shared by every page (`schema`, `basePath`, `hierarchy`, `groups`, `deprecated`, `formatMDXLink`), not on per-page fields such as `entity` or `parentType`.
- Backtick names inside a fenced code block in the reason are linked as well. Keep reasons with code blocks in mind, or skip the fenced regions if you need them left alone.
- `createMDXFormatter` is removed from the spread because core prefers a preset's factory over individually exported formatters.

:::tip

`getSchemaEntity(type)` from `@graphql-markdown/graphql` returns the entity kind (`"enums"`, `"objects"`, …) and unwraps `List`/`NonNull`. It is also the default category folder name in the `entity` and `api` hierarchies, but on-disk folders can differ (the flat hierarchy has none, `formatCategoryFolderName` may add prefixes). Use `toLink` for real URLs.

:::

## Reorder or hide sections before page composition

Use `beforeComposePageTypeHook` to customize the final section order for each type page. This is the recommended approach for section visibility and ordering.

```js title="custom-mdx.mjs"
const beforeComposePageTypeHook = async (event) => {
  // Hide the generated code section
  event.output = event.output.filter((key) => key !== "code");

  // Move "relations" before "metadata" when both are present
  const relationsIndex = event.output.indexOf("relations");
  const metadataIndex = event.output.indexOf("metadata");

  if (
    relationsIndex > -1 &&
    metadataIndex > -1 &&
    relationsIndex > metadataIndex
  ) {
    event.output.splice(relationsIndex, 1);
    event.output.splice(metadataIndex, 0, "relations");
  }
};

export { beforeComposePageTypeHook };
```

## Skip pages with a hook

Use `beforeRenderTypeEntitiesHook` to skip a page. The hook receives the type in `event.data.type`, and `event.preventDefault()` skips the page.

The hook runs before the page's folder and category files are created, so a category whose pages are all skipped is not created.

```js title="custom-mdx.mjs"
const beforeRenderTypeEntitiesHook = async (event) => {
  const { type } = event.data;
  const isInternal = type?.astNode?.directives?.some(
    (directive) => directive.name.value === "internal",
  );
  if (isInternal) event.preventDefault();
};

export { beforeRenderTypeEntitiesHook };
```

Links to a skipped page from other pages are not removed. To hide a type everywhere, use [`skipDocDirective`](/docs/reference/settings#skipdocdirective). Use this hook when the rule depends on more than a directive name, for example on a directive argument.
