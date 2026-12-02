# yard

YARD formatter for GraphQL documentation output.

YARD (the Ruby documentation tool) renders the generated pages as "extra
files" (`yard doc - docs/graphql/index.md ...`) with its default kramdown
Markdown provider. Builds on the shared defaults and adapts the output to
YARD:

- no YAML front matter (YARD would print it as text), only a `# @title`
  metadata comment;
- every title is an `<h1 id="<name>-page">` heading, so no page name can
  take one of YARD's layout ids (`search`, `menu`, `toc`, …);
- internal links point to `file.<name>.html`, where YARD writes extra files;
- code fences use `~~~`, the only fence kramdown's own syntax knows, longer
  than any tilde line inside the block;
- headings are raised one level so the table of contents has no empty level;
- the flat hierarchy is always used: YARD names each page after its file
  basename only, and the flat hierarchy prefixes the kind (`objects-user.md`),
  so names stay unique;
- an `index.md` page listing every generated page is written at the end.

## Variables

### afterRenderFilesHook

```ts
const afterRenderFilesHook: RenderFilesHook;
```

Defined in: [yard/index.ts:387](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L387)

Writes `index.md`, the entry page listing every generated page.

#### Param

**event**

Hook event with `outputDir`, `pages` and `outputAdapter`

---

### afterRenderTypeEntitiesHook

```ts
const afterRenderTypeEntitiesHook: RenderTypeEntitiesHook;
```

Defined in: [yard/index.ts:282](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L282)

Rewrites each rendered page for kramdown (see [toYardMarkdown](#toyardmarkdown)).

---

### mdxExtension

```ts
const mdxExtension: ".md";
```

Defined in: [yard/index.ts:57](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L57)

File extension used for generated pages.

## Functions

### afterConfigBuildHook()

```ts
function afterConfigBuildHook(event): void;
```

Defined in: [yard/index.ts:302](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L302)

Switches the run to the flat hierarchy.

YARD writes every extra file at the site root as `file.<basename>.html`, so
the folders of the `api` and `entity` hierarchies are lost and pages of
different kinds collide (the query `user` and the type `User` both become
`file.user.html`). The flat hierarchy prefixes each page with its kind
(`queries-user.md`, `objects-user.md`) and builds matching links.

A warning is logged when another hierarchy was configured. The resolved
config cannot tell an explicit `api` from the default, so only a hierarchy
other than a plain `api` is reported.

#### Parameters

##### event

`unknown`

Config build event, whose `data.config` is the resolved configuration

#### Returns

`void`

---

### createMDXFormatter()

```ts
function createMDXFormatter(_meta?): Formatter;
```

Defined in: [yard/index.ts:334](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L334)

Creates a YARD formatter.

#### Parameters

##### \_meta?

`Maybe`&lt;`MetaInfo`&gt;

Unused metadata parameter

#### Returns

`Formatter`

A complete Formatter implementation for YARD output

---

### formatMDXAdmonition()

```ts
function formatMDXAdmonition(admonition, _meta): MDXString;
```

Defined in: [yard/index.ts:155](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L155)

Formats an admonition as a YARD note block.
`markdown="1"` makes kramdown parse the Markdown inside the `div`.

#### Parameters

##### admonition

`AdmonitionType`

Admonition data with text, title, and type

##### \_meta

`Maybe`&lt;`MetaInfo`&gt;

Unused metadata parameter

#### Returns

`MDXString`

Formatted admonition string

---

### formatMDXBadge()

```ts
function formatMDXBadge(badge): MDXString;
```

Defined in: [yard/index.ts:142](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L142)

Formats a badge as YARD's own inline label (like `readonly`).

#### Parameters

##### badge

`Badge`

Badge data containing text

#### Returns

`MDXString`

A `<span class="note title">` element, with `deprecated` when relevant

---

### formatMDXDetails()

```ts
function formatMDXDetails(option): MDXString;
```

Defined in: [yard/index.ts:185](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L185)

Formats a collapsible section (deprecated fields) as a bold label.

kramdown would print the Markdown inside an HTML `<details>` block as text,
and a heading would break the page outline at varying nesting depths.

The output is split on `\r` into [openSection, closeSection], as the printer
expects: the section items are inserted between the two halves.

#### Parameters

##### option

`CollapsibleOption`

Configuration for the section label

#### Returns

`MDXString`

Bold label + split marker

---

### formatMDXFrontmatter()

```ts
function formatMDXFrontmatter(_props, formatted): MDXString;
```

Defined in: [yard/index.ts:68](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L68)

Turns the front matter title into a YARD `# @title` metadata comment.
YARD reads `# @key value` lines at the top of an extra file as metadata and
strips them along with the HTML comment, whereas YAML front matter would be
printed as text.

#### Parameters

##### \_props

`Maybe`&lt;`FrontMatterOptions`&gt;

Unused front matter options

##### formatted

`Maybe`&lt;`string`[]&gt;

Pre-formatted front matter lines produced by the printer

#### Returns

`MDXString`

The metadata comment, or an empty string when there is no title

---

### formatMDXLink()

```ts
function formatMDXLink(link): TypeLink;
```

Defined in: [yard/index.ts:117](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L117)

Turns internal links into `file.<basename>.html` links.
External links, `#`-only links and links already in YARD form are returned
unchanged.

#### Parameters

##### link

`TypeLink`

Link data with text and URL

#### Returns

`TypeLink`

Link object with the YARD page as URL

---

### formatMDXTitle()

```ts
function formatMDXTitle(title): MDXString;
```

Defined in: [yard/index.ts:91](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L91)

Formats the page title as an HTML level 1 heading with a `<name>-page` id.

kramdown would give `# search` the id `search`, which is also the id of
YARD's mobile menu button: YARD's stylesheet hides `#search` on wide screens
and pins it to the top right corner otherwise, so the title would be hidden
or misplaced.
Every title gets the same suffixed id, so no page name can clash with YARD's
layout (`menu`, `footer`, `toc`, …).

#### Parameters

##### title

`string`

The page title

#### Returns

`MDXString`

The `<h1 id="<name>-page">` heading

---

### pageSection()

```ts
function pageSection(category, filePath): string;
```

Defined in: [yard/index.ts:372](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L372)

Returns the index section of a page.

In the flat hierarchy, which this preset always uses, every page has the
category `schema`, and the kind is the file name prefix
(`queries-search.md`), as the renderer writes it.

#### Parameters

##### category

`string`

Category of the page, as given by the renderer

##### filePath

`string`

Path of the page

#### Returns

`string`

The section title, such as `Queries`

---

### toYardMarkdown()

```ts
function toYardMarkdown(content): string;
```

Defined in: [yard/index.ts:251](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L251)

Converts generated Markdown to what YARD's kramdown renders correctly.

Outside code fences, headings `###` to `######` are raised one level (the
printer starts sections at `###`, which leaves an empty level in YARD's table
of contents). Backtick fences become `~~~` fences, as kramdown's own syntax
only knows those: a backtick fence renders as inline code. The new fence is
one tilde longer than the longest tilde run inside the block, since kramdown
closes a `~~~` fence on any line of at least as many tildes.

#### Parameters

##### content

`string`

Markdown page content

#### Returns

`string`

The converted content

---

### yardPageName()

```ts
function yardPageName(path): string;
```

Defined in: [yard/index.ts:101](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/index.ts#L101)

Returns the name YARD gives an extra file.
YARD writes every extra file at the site root as `file.<basename>.html`.

#### Parameters

##### path

`string`

Path of the Markdown page

#### Returns

`string`

The `file.<basename>.html` name
