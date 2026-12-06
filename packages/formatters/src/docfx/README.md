# DocFX Formatter

Formatter preset for [DocFX](https://dotnet.github.io/docfx/).

## Installation

```bash
npm install @graphql-markdown/formatters
```

## Quick Start

```js
import { runGraphQLMarkdown } from "@graphql-markdown/cli";

await runGraphQLMarkdown({
  schema: "./schema.graphql",
  rootPath: "./docs",
  baseURL: "api",
  formatter: "@graphql-markdown/formatters/docfx",
});
```

## Configuration

### GraphQL Config

```yaml
schema: ./schema.graphql
extensions:
  graphql-markdown:
    rootPath: ./docs
    baseURL: api
    formatter: "@graphql-markdown/formatters/docfx"
```

## Features

- **DocFX Alerts**: Uses `> [!NOTE]`, `> [!WARNING]` alert syntax rendered by DocFX's Markdown pipeline (not GitHub's; the two share syntax but use separate renderers)
- **Markdown Extension**: Generates `.md` files
- **Page Title**: Prints the page title as a visible `# Title` heading after the front matter (`formatMDXTitle`), since DocFX only uses the front matter `title` for the document `<title>`
- **UID Frontmatter**: Injects a `uid` field derived from the page path for DocFX cross-reference resolution between pages
- **TOC Generation**: Builds `toc.yml` navigation files as pages are generated
- **Section Anchors**: Field and argument headings get an HTML anchor (`<a id="name"></a>`) named after the entity, since DocFX does not support the `{#id}` heading id syntax by default
- **Bootstrap Badges**: Badge variants map to Bootstrap 5 contextual classes (available in DocFX's modern template)

## Custom Overrides

To customize formatting behavior, create your own MDX module:

```js
// modules/custom-mdx.cjs
const preset = require("@graphql-markdown/formatters/docfx");

const formatMDXAdmonition = (admonition) => {
  // Map all admonitions to DocFX NOTE (e.g. for older DocFX versions)
  return `> [!NOTE]\n> ${admonition.text}`;
};

module.exports = {
  ...preset,
  formatMDXAdmonition,
};
```

The `uid` field in frontmatter is computed from `props.id` by the default formatter and rewritten to a path-derived value by `transformRenderedPage`, in memory before the page is written (`afterRenderTypeEntitiesHook` only maintains the `toc.yml` files). Override `formatMDXFrontmatter` only if you need to change the frontmatter structure beyond the `uid` field.

## Examples

See the complete implementation: [demo-docfx](https://github.com/graphql-markdown/demo-docfx)

## Links

- [DocFX Documentation](https://dotnet.github.io/docfx/)
