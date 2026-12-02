# YARD Formatter

Formatter preset for [YARD](https://yardoc.org/), the Ruby documentation tool. YARD renders the generated pages as "extra files" with its default kramdown Markdown provider.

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
  baseURL: "graphql",
  homepage: false,
  printTypeOptions: { hierarchy: "flat" },
  formatter: "@graphql-markdown/formatters/yard",
});
```

## Configuration

### GraphQL Config

```yaml
schema: ./schema.graphql
extensions:
  graphql-markdown:
    rootPath: ./docs
    baseURL: graphql
    homepage: false
    printTypeOptions:
      hierarchy: flat
    formatter: "@graphql-markdown/formatters/yard"
```

`homepage: false` because the preset writes its own `graphql/index.md`.

`hierarchy: flat` is recommended: YARD names each page after its file basename only (`file.<basename>.html`), and the flat hierarchy prefixes the kind to every page (`objects-user.md`, `queries-user.md`), so names stay unique.

## YARD setup

`.yardopts`:

```
--markup markdown
--markup-provider kramdown
--readme README.md
lib/**/*.rb
-
docs/graphql/index.md
docs/graphql/*.md
```

Files are listed in the order given, so keep `index.md` first. The `Gemfile` needs `yard` and `kramdown`.

Link to a generated page from a Ruby docstring with:

```ruby
# See {file:docs/graphql/objects-user.md User}.
```

## Features

- **Metadata instead of front matter**: YARD would print YAML front matter as text, so pages start with a `# @title` comment that YARD reads and strips
- **YARD links**: internal links become `file.<basename>.html` (anchors are kept, external links are unchanged)
- **kramdown fences**: backtick fences become `~~~ lang` fences, the only fence kramdown's own syntax knows (backticks render as inline code)
- **Heading levels**: headings are raised one level so YARD's table of contents has no empty level
- **Safe titles**: titles such as `search` are rendered as `<h1 id="search-page">`, since kramdown would reuse the id of YARD's mobile search box, hidden on wide screens
- **YARD notes**: badges and admonitions use YARD's own `note` styles (`deprecated`, `todo`) with `markdown="1"` blocks
- **Index page**: `index.md` lists every generated page by category
- **Collision warning**: pages that YARD would write to the same `file.<basename>.html` are reported once per name

## Limitations

- **Page names**: with the `api` or `entity` hierarchies, pages of different kinds can share a name (a query `user` and a type `User`), and YARD keeps only one. The preset warns; use the `flat` hierarchy.
- **Syntax highlighting**: YARD only highlights Ruby. The demo adds GraphQL and JSON highlighters in [syntax_highlight.rb](https://github.com/graphql-markdown/demo-yard/blob/main/yard/syntax_highlight.rb).
- **Other Markdown providers** (redcarpet, commonmarker): `~~~` fences work, but `markdown="1"` notices are kramdown-only.

## Custom Overrides

```js
// modules/custom-mdx.mjs
import * as YardMDX from "@graphql-markdown/formatters/yard";

export const formatMDXBadge = ({ text }) => `**${text}**`;

export default { ...YardMDX, formatMDXBadge };
```

## Examples

- Live demo: [graphql-markdown.dev/demo-yard](https://graphql-markdown.dev/demo-yard/)
- Source: [demo-yard](https://github.com/graphql-markdown/demo-yard)

## Links

- [YARD Documentation](https://yardoc.org/)
