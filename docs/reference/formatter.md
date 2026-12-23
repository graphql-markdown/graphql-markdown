---
sidebar_position: 34
description: Write a custom MDX formatter module for any documentation framework, or extend a formatter preset. Covers the module contract, the formatMDXDetails delimiter, and lifecycle hooks.
keywords:
  - custom MDX formatter
  - formatter module
  - formatMDXDetails
  - extend formatter preset
---

# Custom formatter

Use a custom formatter module for a framework without a preset, or to change how a preset renders pages. The module exports the formatter functions below. The defaults cover the rest.

## MDX module contract

A custom MDX module can export any of these formatter functions:

| Export                     | Type                                                              | Description                                                                                                                                     |
| -------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `formatMDXBadge`           | `(badge: { text, classname? }) => string`                         | Format type badges (deprecated, required, etc.)                                                                                                 |
| `formatMDXAdmonition`      | `(admonition: { text, title, type, icon? }, meta?) => string`     | Format callout/warning blocks                                                                                                                   |
| `formatMDXBullet`          | `(text?: string) => string`                                       | Format bullet point separators                                                                                                                  |
| `formatMDXDetails`         | `(option: { dataOpen, dataClose? }) => string`                    | Format collapsible sections                                                                                                                     |
| `formatMDXFrontmatter`     | `(props?, formatted?: string[], context?: { entity? }) => string` | Format page frontmatter; `context.entity` is the page's entity kind (e.g. `objects`, `queries`)                                                 |
| `formatMDXLink`            | `(link: { text, url }) => { text, url }`                          | Transform type links                                                                                                                            |
| `formatMDXNameEntity`      | `(name: string, parentType?: string) => string`                   | Format named entity references                                                                                                                  |
| `formatMDXPermalink`       | `(id: string) => string`                                          | Format section header permalinks                                                                                                                |
| `formatMDXSpecifiedByLink` | `(url: string) => string`                                         | Format scalar specification links. Receives an absolute `http(s)` URL; encode it for where you write it (for example as an HTML attribute)      |
| `formatMDXTitle`           | `(title: string) => string`                                       | Optional: format a visible page title printed after the frontmatter (e.g. `# Title`), for frameworks that do not render the frontmatter `title` |

Optional exports:

| Export           | Type     | Description                                    |
| ---------------- | -------- | ---------------------------------------------- |
| `mdxDeclaration` | `string` | Import statements prepended to generated files |
| `mdxExtension`   | `string` | Custom file extension (defaults to `.mdx`)     |

Export only the functions your framework needs. Missing functions use the default HTML-like implementation.

## `formatMDXDetails` contract

The string returned by `formatMDXDetails` **must** contain a single `\r` (carriage return) as a delimiter between the opening and closing parts. The printer splits on `"\r"` to wrap content. Use `\r` only for that separator and `\n` for line breaks.

The first example below is correct. The other two break the contract.

```js
// ✅ correct — use \n for line breaks and a single standalone \r as the delimiter
export const formatMDXDetails = ({ dataOpen }) =>
  `\n\n<MyDetails label="${dataOpen}">\n\r</MyDetails>\n\n`;

// ❌ incorrect — no \r means the closing tag is lost
export const formatMDXDetails = ({ dataOpen }) =>
  `\n\n<MyDetails label="${dataOpen}">\n</MyDetails>\n\n`;

// ❌ incorrect — CRLF introduces extra \r characters
export const formatMDXDetails = ({ dataOpen }) =>
  `\r\n\r\n<MyDetails label="${dataOpen}">\r\n\r</MyDetails>\r\n\r\n`;
```

## Extending a preset

To customize a preset, spread its exports and override the formatters you want to change:

```js
// src/modules/custom-mdx.cjs
const PresetMDX = require("@graphql-markdown/formatters/starlight");

const formatMDXBadge = ({ text, classname }) => {
  // Your custom logic
  return `<Badge>${text}</Badge>`;
};

module.exports = {
  ...PresetMDX,
  formatMDXBadge,
};
```

Formatter functions you export override the ones built by the preset's `createMDXFormatter`. This requires `@graphql-markdown/core` since this release.

## Lifecycle hooks

A custom MDX module can also export lifecycle hooks. The [hooks reference](/docs/reference/hooks#available-hooks) lists them, and [Hooks recipes](/docs/customize/hooks) shows examples.

In TypeScript, take the hook types from `@graphql-markdown/types` (see [Type your hooks](/docs/reference/hooks#type-your-hooks)):

```ts title="custom-mdx.mts"
import type { RenderFilesHook } from "@graphql-markdown/types";

export const afterRenderFilesHook: RenderFilesHook = async (event) => {
  const { outputDir, pages } = event.data;
  const written = pages.flat().filter(Boolean);
  console.log(`${written.length} pages written to ${outputDir}`);
};
```

For a formatter override combined with a hook, see [Link entities in deprecation reasons](/docs/customize/hooks#link-entities-in-deprecation-reasons).
