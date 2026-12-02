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

Defined in: yard/index.ts:402

Writes `index.md`, the entry page listing every generated page.

#### Param

**event**

Hook event with `outputDir`, `pages` and `outputAdapter`

---

### afterRenderTypeEntitiesHook

```ts
const afterRenderTypeEntitiesHook: RenderTypeEntitiesHook;
```

Defined in: yard/index.ts:298

Rewrites each rendered page for kramdown (see [toYardMarkdown](#toyardmarkdown)).

---

### mdxExtension

```ts
const mdxExtension: ".md";
```

Defined in: yard/index.ts:53

File extension used for generated pages.

---

### YARD\_LAYOUT\_IDS

```ts
const YARD_LAYOUT_IDS: readonly [
  "content",
  "filecontents",
  "footer",
  "full_list",
  "header",
  "listing",
  "main",
  "main_progress",
  "menu",
  "nav",
  "resizer",
  "search",
  "toc",
];
```

Defined in: yard/index.ts:59

Element ids YARD's own layout uses. A kramdown heading with one of these
names would get a clashing id.

## Functions

### afterConfigBuildHook()

```ts
function afterConfigBuildHook(event): void;
```

Defined in: yard/index.ts:318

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

Defined in: yard/index.ts:350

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

Defined in: yard/index.ts:173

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

Defined in: yard/index.ts:160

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

Defined in: yard/index.ts:203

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

Defined in: yard/index.ts:84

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

Defined in: yard/index.ts:135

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

Defined in: yard/index.ts:105

Formats the page title as a level 1 heading.

Titles matching an element id of YARD's layout (e.g. `search`) are rendered
as an HTML heading with a distinct id: kramdown would give `# search` the id
`search`, the id of YARD's mobile search box, which YARD hides on wide
screens, so the title would disappear.

#### Parameters

##### title

`string`

The page title

#### Returns

`MDXString`

The title heading

---

### pageSection()

```ts
function pageSection(category, filePath): string;
```

Defined in: yard/index.ts:387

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

Defined in: yard/index.ts:267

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

Defined in: yard/index.ts:119

Returns the name YARD gives an extra file.
YARD writes every extra file at the site root as `file.<basename>.html`.

#### Parameters

##### path

`string`

Path of the Markdown page

#### Returns

`string`

The `file.<basename>.html` name
