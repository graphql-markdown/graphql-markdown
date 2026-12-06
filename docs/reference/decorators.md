---
sidebar_position: 32
description: Reference for GraphQL-Markdown decorators. The semantics of the predicate, resolve, render and position options, and the helper functions that ship with the packages.
keywords:
  - GraphQL decorators
  - decorator options
  - predicate
  - resolve
  - render
  - position
  - helpers
---

import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";

# Decorators

A decorator selects **nodes** in the schema with a **predicate**, produces values with **resolve**, and renders them with **render**. **Position** says where the result goes.

This page describes how each option behaves and which helpers exist. For a walkthrough, see [Decorators](/docs/customize/decorators). For the setting, see [`decorators`](/docs/reference/settings#decorators). For signatures, see the [API reference](/api).

## Options

Each decorator has a key. The key is a free-form, unique id. It need not name a schema directive, and it does not become the section heading (set `title` for that). It must not be a built-in section name (see [Position](#position)).

The decorator accepts these options:

| Option      | Required | Description                                                                                                                                      |
| ----------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `predicate` | no       | Selects the nodes this decorator applies to (see [Predicate](#predicate)). Defaults to matching every node.                                      |
| `resolve`   | no       | Produces the values passed to `render` (see [Resolve](#resolve)). Defaults to none (an empty array).                                             |
| `render`    | yes      | Callback returning the content as Markdown (see [Render](#render)).                                                                              |
| `title`     | no       | Section heading. Omit for bare, titleless output — this is how a badge or an appended description line is expressed (see [Position](#position)). |
| `level`     | no       | Heading level, defaults to `3`. Ignored when `title` is absent.                                                                                  |
| `position`  | no       | Placement relative to another section, or into a named slot (see [Position](#position)). Defaults to last.                                       |

A decorator is skipped, and nothing is printed, when its predicate does not match, `resolve` returns nothing, or `render` returns nothing.

### Predicate

`predicate` is `(type, options) => boolean`, evaluated once per node, and defaults to matching every node (`always()`). `@graphql-markdown/graphql` exports the common building blocks:

- `hasDirectiveNamed(name)` — the node carries a directive named `name`.
- `hasAnyDirective()` — the node carries at least one directive.
- `isEntity(...kinds)` — the node's schema entity kind is one of `kinds` (`"queries"`, `"mutations"`, `"subscriptions"`, `"objects"`, `"interfaces"`, `"unions"`, `"enums"`, `"inputs"`, `"scalars"`, `"directives"`).
- `and(...predicates)`, `or(...predicates)`, `not(predicate)` — compose predicates.
- `always()` — matches every node; the default.

```js title=".graphqlrc.js"
const { hasDirectiveNamed, isEntity, and } = require("@graphql-markdown/graphql");
const { escapeMDX } = require("@graphql-markdown/utils");

decorators: {
  responses: {
    // highlight-next-line
    predicate: and(hasDirectiveNamed("httpResponse"), isEntity("queries", "mutations")),
    title: "Responses",
    resolve: /* ... */,
    render: (values) => values.map((v) => `- ${escapeMDX(`\`${v.code}\``)} ${escapeMDX(v.description)}`).join("\n"),
  },
}
```

:::info

A decorator declaring an explicit `predicate` but no `resolve` still renders once, with an empty record, whenever the predicate matches — this is a _marker_ decorator (see [the marker example](/docs/customize/decorators#a-badge-from-a-directive-with-no-arguments)), useful for a directive whose mere presence is the content. If that is not the intent, supply `resolve` too.

:::

### Resolve

`resolve` is `(type, options) => values`, producing the records `render` receives; it defaults to producing none. A decorator declaring neither `predicate` nor `resolve` is a no-op by construction (`predicate` matches everything, `resolve` produces nothing to substitute) — declare at least one.

For a directive-driven decorator that needs the directive's argument values, `@graphql-markdown/graphql` provides a ready-made `resolve`:

```js
const { directiveOccurrences, directiveOccurrence } = require("@graphql-markdown/graphql");

// one record per occurrence, in schema declaration order — for a `repeatable` directive
resolve: directiveOccurrences("httpResponse"),

// a single record — for a directive that is not `repeatable`
resolve: directiveOccurrence("meta"),
```

Write `resolve` by hand instead when the values need further transformation, or do not come from a directive's arguments at all — for instance, derived from a nested field, or from a different data source entirely:

```js
resolve: (type, options) => {
  const directive = getDirectiveFromSchema("httpResponse", options);
  return directive ? getTypeDirectiveValuesList(directive, type) : [];
},
```

`directiveOccurrences`/`directiveOccurrence` are exactly this pattern, packaged up.

### Render

`render` receives the resolved values, the print options in effect, and a context:

```js
render: (values, options, context) => {
  // values: [ { code: 200, description: "OK" }, { code: 404, description: "User not found" } ]
  // options: the print options in effect for the node being rendered
  // context: { id, type, entity }
};
```

- `context.id` — the decorator's id.
- `context.type` — the GraphQL node being printed.
- `context.entity` — the node's schema entity kind, when resolvable.

:::warning

`render` returns Markdown/MDX that is printed into the page as-is: it is not escaped. Escape any value that comes from the schema (descriptions, directive arguments) with `escapeMDX` from `@graphql-markdown/utils`, or text in the schema can inject HTML, JSX or MDX expressions into the generated page. Escape a value shown as inline code together with its backticks, ```escapeMDX(`\`${value}\``)```, so it still renders as code, and encode values used in a URL with `encodeURIComponent`.

:::

There is no `context.directive`: a decorator that only needs a directive's _definition_ (not per-occurrence argument values), such as one wrapping `directiveDescriptor`/`directiveTag`, can resolve it directly in `render` with `getDirectiveFromSchema`, skipping `resolve` entirely — or with `@graphql-markdown/helpers`'s `withDirective`, which wraps exactly that lookup (see [migrating from `customDirective`](/docs/customize/decorators#migrating-from-customdirective) for a full example).

Optional directive arguments that were omitted are absent from a resolved record rather than set to `undefined`, so give them a fallback.

A decorator declared without a `title` renders bare content: this is how a badge or an appended description line is expressed, using `position: { into: <slot> }` to say where.

### Position

`position` places a decorator relative to another one, or into a named slot outside the page's section order.

**Splicing into the section order** — `{ after: "<section>" }` or `{ before: "<section>" }`. The built-in sections are, in their default order:

`tags`, `description`, `code`, `metadata`, `example`, `relations`

The page header sections, always printed first, are reserved too and cannot be used as a decorator id: `header`, `metatags`, `mdxDeclaration` and `title`.

Another decorator can also be named, by its id, as long as it is declared earlier. A decorator whose `position` names an unknown section is appended last.

**Into a named slot** — `{ into: "<slot>" }` appends the decorator's bare (titleless) content into a slot that is not itself a page section:

| Slot          | Appears                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------- |
| `description` | Appended after the node's description text (the type's, or a field/argument's).           |
| `tags`        | Alongside the type-badges/deprecation tags on the heading's metadata line.                |
| `badges`      | Alongside the built-in type badges (`non-null`, `scalar`, …) on a member's metadata line. |
| `permalink`   | Next to the permalink icon on a member's metadata line.                                   |
| `metadata`    | Appended at the end of a member's metadata line, after badges/tags/permalink.             |

A decorator using `into` is excluded from the page's section order entirely — it never has a heading, regardless of `title`.

`badges`, `permalink`, and `metadata` are only reachable from a member's line (a field, argument, or enum value). They have no type-heading equivalent, so a decorator targeting one of them never renders for the type itself. Use `description` or `tags` for type-level placement instead.

Conversely, `description` and `tags` are shared between the heading and every member row. A predicate that isn't scoped tightly enough (matching, say, both a type and its own fields) renders the decorator in both places.

The `example` section is itself a specialized decorator: it is built from the [`printTypeOptions.exampleSection`](/docs/reference/settings#printtypeoptions) option and rendered as a code block. Configure it through that option, not through `decorators`.

:::tip

Use [`beforeComposePageTypeHook`](/docs/reference/hooks) when the placement has to be decided per type, rather than once in the configuration.

:::

## Helpers

The packages `@graphql-markdown/helpers` and `@graphql-markdown/graphql` provide helper functions to get started quickly.

`@graphql-markdown/helpers` is an optional peer dependency. Install it before use:

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npm i @graphql-markdown/helpers
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm add @graphql-markdown/helpers
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn add @graphql-markdown/helpers
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bun add @graphql-markdown/helpers
```

</TabItem>
</Tabs>

### `@graphql-markdown/helpers`

- [`directiveDescriptor`](/api/helpers/directives/descriptor)
- [`directiveTag`](/api/helpers/directives/tag)
- [`withDirective`](/api/helpers/directives/with-directive) — wraps a `render` that only needs a directive's definition (see [migrating from `customDirective`](/docs/customize/decorators#migrating-from-customdirective)).

### `@graphql-markdown/graphql`

Predicate helpers (see [Predicate](#predicate)):

- [`hasDirectiveNamed`](/api/graphql/predicate#hasdirectivenamed)
- [`hasAnyDirective`](/api/graphql/predicate#hasanydirective)
- [`isEntity`](/api/graphql/predicate#isentity)
- [`and`](/api/graphql/predicate#and), [`or`](/api/graphql/predicate#or), [`not`](/api/graphql/predicate#not)
- [`always`](/api/graphql/predicate#always)
- [`isOperation`](/api/graphql/guard#isoperation) and the other type guards — any single-argument one doubles as a predicate (see [response type for operations](/docs/customize/decorators#response-type-for-operations)).

Directive-value helpers (see [Resolve](#resolve)):

- [`directiveOccurrences`](/api/graphql/predicate#directiveoccurrences) — ready-made `resolve` for a `repeatable` directive.
- [`directiveOccurrence`](/api/graphql/predicate#directiveoccurrence) — ready-made `resolve` for a non-repeatable directive.
- [`getDirectiveFromSchema`](/api/graphql/predicate#getdirectivefromschema)
- [`getTypeDirectiveValues`](/api/graphql/introspection#gettypedirectivevalues)
- [`getTypeDirectiveValuesList`](/api/graphql/introspection#gettypedirectivevalueslist)
- [`getTypeDirectiveArgValue`](/api/graphql/introspection#gettypedirectiveargvalue)

### `@graphql-markdown/printer-legacy`

- [`Printer.printCode`](/api/printer-legacy/printer#printcode) — renders a type's SDL as a code block, reused in [response type for operations](/docs/customize/decorators#response-type-for-operations).
- [`Printer.printBadge`](/api/printer-legacy/printer#printbadge) — formats a `Badge` object into Markdown, reused in [migrating from `customDirective`](/docs/customize/decorators#migrating-from-customdirective).
