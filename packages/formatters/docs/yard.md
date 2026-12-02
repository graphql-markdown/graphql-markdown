# yard

YARD formatter for GraphQL documentation output.

YARD (the Ruby documentation tool) renders the generated pages as "extra
files" (`yard doc - docs/graphql/index.md ...`) with its default kramdown
Markdown provider. Builds on the shared defaults and adapts the output to
YARD:

- no YAML front matter (YARD would print it as text), only a `# @title`
  metadata comment;
- internal links point to `file.<name>.html`, where YARD writes extra files;
- code fences use `~~~`, the only fence kramdown's own syntax knows;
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

Defined in: yard/index.ts:380

Writes `index.md`, the entry page listing every generated page.

#### Param

**event**

Hook event with `outputDir`, `pages` and `outputAdapter`

---

### afterRenderTypeEntitiesHook

```ts
const afterRenderTypeEntitiesHook: RenderTypeEntitiesHook;
```

Defined in: yard/index.ts:276

Rewrites each rendered page for kramdown (see [toYardMarkdown](#toyardmarkdown)).

---

### mdxExtension

```ts
const mdxExtension: ".md";
```

Defined in: yard/index.ts:54

File extension used for generated pages.

## Functions

### afterConfigBuildHook()

```ts
function afterConfigBuildHook(event): void;
```

Defined in: yard/index.ts:296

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

Defined in: yard/index.ts:328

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

Defined in: yard/index.ts:151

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

Defined in: yard/index.ts:138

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

Defined in: yard/index.ts:181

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

Defined in: yard/index.ts:65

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

Defined in: yard/index.ts:113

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

Defined in: yard/index.ts:87

Formats the page title as an HTML level 1 heading with a `<name>-page` id.

kramdown would give `# search` the id `search`, which is also the id of
YARD's mobile menu button: YARD's stylesheet hides `#search` on wide screens
and moves it to the top right corner otherwise, so the title would disappear.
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

Defined in: yard/index.ts:365

Returns the index section of a page.

With `hierarchy: "flat"` every page has the category `schema`, and the kind
is the file name prefix (`queries-search.md`), as the renderer writes it.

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

Defined in: yard/index.ts:245

Converts generated Markdown to what YARD's kramdown renders correctly.

Outside code fences, headings `###` to `######` are raised one level (the
printer starts sections at `###`, which leaves an empty level in YARD's table
of contents). Backtick fences become `~~~` fences, as kramdown's own syntax
only knows those: a backtick fence renders as inline code.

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

Defined in: yard/index.ts:97

Returns the name YARD gives an extra file.
YARD writes every extra file at the site root as `file.<basename>.html`.

#### Parameters

##### path

`string`

Path of the Markdown page

#### Returns

`string`

The `file.<basename>.html` name
