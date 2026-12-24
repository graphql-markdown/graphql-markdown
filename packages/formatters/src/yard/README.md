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
    formatter: "@graphql-markdown/formatters/yard"
```

`homepage: false` because the preset writes its own `graphql/index.md`.

The preset always uses the flat hierarchy (`printTypeOptions.hierarchy: flat`). YARD names each page after its file basename only (`file.<basename>.html`), so with folders the query `user` and the type `User` would both become `file.user.html`. The flat hierarchy prefixes the kind to every page (`queries-user.md`, `objects-user.md`), so names stay unique. A warning is logged when another hierarchy is configured.

## YARD setup

`.yardopts`:

```text
--markup markdown
--markup-provider kramdown
--readme README.md
lib/**/*.rb
-
docs/graphql/index.md
docs/graphql/*.md
```

Files are listed in the order given, so keep `index.md` first. The `Gemfile` needs `yard` and `kramdown`.

The `docs/graphql/*.md` line also includes the changelog page (`changelog.md`). If you list files one by one, add `docs/graphql/changelog.md`.

Link to a generated page from a Ruby docstring with:

```ruby
# See {file:docs/graphql/objects-user.md User}.
```

## Features

- **Metadata instead of front matter**: YARD would print YAML front matter as text, so pages start with a `# @title` comment that YARD reads and strips
- **YARD links**: internal links become `file.<basename>.html` (anchors are kept, external links are unchanged)
- **kramdown fences**: backtick fences become `~~~ lang` fences, the only fence kramdown's own syntax knows (backticks render as inline code)
- **Heading levels**: headings are raised one level so YARD's table of contents has no empty level
- **Safe titles**: every title is an `<h1 id="<name>-page">` heading. kramdown would give `# search` the id of YARD's mobile menu button (`#search`), which YARD's stylesheet hides on wide screens, so no page name can clash with YARD's layout ids
- **YARD notes**: badges and admonitions use YARD's own `note` styles (`deprecated`, `todo`) with `markdown="1"` blocks
- **Index page**: `index.md` lists every generated page by category, then links to the [schema changelog](https://graphql-markdown.dev/docs/guides/schema-changelog) when `changelog` is set
- **Flat hierarchy**: set by an `afterConfigBuildHook`, so page names stay unique once YARD flattens them

## Limitations

- **Syntax highlighting**: YARD only highlights Ruby. The demo adds GraphQL and JSON highlighters in [syntax_highlight.rb](https://github.com/graphql-markdown/demo-yard/blob/main/yard/syntax_highlight.rb).
- **Project changelog**: YARD names a page after its file name, so your own `CHANGELOG.md` and the schema changelog become `file.CHANGELOG.html` and `file.changelog.html`. On case-insensitive disks (the default on macOS and Windows) one overwrites the other, and a project `changelog.md` does so on every system: the file listed last in `.yardopts` wins. To keep both, give yours another name, for example `ln -s CHANGELOG.md HISTORY.md`, and list `HISTORY.md` in `.yardopts`.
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
