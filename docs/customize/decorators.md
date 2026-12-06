---
sidebar_position: 20
id: decorators
pagination_prev: null
pagination_next: null
description: Select any node in your schema with a predicate and render a custom section, badge, or description text for it.
keywords:
  - GraphQL decorators
  - custom directive
  - predicate
  - badges
  - documentation sections
---

# Decorators

Use decorators to add custom sections, badges, or description text to the generated pages. For the options, the helpers and how `position` works, see the [decorators reference](/docs/reference/decorators).

A decorator selects **nodes** in the schema with a **predicate**. A node is a type, field, or argument the printer is about to render, and the predicate defaults to every node.

Values come from a **resolve** callback (default: none). A **render** callback you provide turns them into content. A decorator with a `title` becomes its own top-level section of the type page. One without a `title` renders bare content into a named slot instead, such as a badge next to the heading or a line appended to the description.

## Usage

This walkthrough shows the most common case: a decorator driven by a directive. A directive is not required. For a decorator driven by the schema's own shape, see [response type for operations](#response-type-for-operations).

**1. Declare a directive in the schema**

Mark it `repeatable` when a type can carry more than one occurrence.

```graphql
directive @httpResponse(
  code: Int!
  description: String
) repeatable on FIELD_DEFINITION

type Query {
  user(id: ID!): User
    @httpResponse(code: 200, description: "OK")
    @httpResponse(code: 404, description: "User not found")
}
```

**2. Declare the decorator in the configuration**

```js title=".graphqlrc.js"
const { getDirectiveFromSchema, getTypeDirectiveValuesList, hasDirectiveNamed } = require("@graphql-markdown/graphql");
const { escapeMDX } = require("@graphql-markdown/utils");

decorators: {
  responses: {
    predicate: hasDirectiveNamed("httpResponse"),
    title: "Responses",
    position: { after: "metadata" },
    resolve: (type, options) => {
      const directive = getDirectiveFromSchema("httpResponse", options);
      return directive ? getTypeDirectiveValuesList(directive, type) : [];
    },
    render: (values) => {
      return [
        "| Code | Description |",
        "| ---- | ----------- |",
        ...values.map((value) => `| ${escapeMDX(`\`${value.code}\``)} | ${escapeMDX(value.description ?? "")} |`),
      ].join("\n");
    },
  },
}
```

:::tip

`resolve` here is exactly what [`directiveOccurrences`](/docs/reference/decorators#resolve) does — use `resolve: directiveOccurrences("httpResponse")` instead of spelling it out, unless the values need further transformation.

:::

**3. The section is rendered on the page**

```md
### Responses

| Code  | Description    |
| ----- | -------------- |
| `200` | OK             |
| `404` | User not found |
```

## Examples

### Response headers

```graphql
directive @httpHeader(
  name: String!
  required: Boolean = false
) repeatable on FIELD_DEFINITION
```

```js
const { directiveOccurrences, hasDirectiveNamed } = require("@graphql-markdown/graphql");
const { escapeMDX } = require("@graphql-markdown/utils");

{
  httpHeader: {
    predicate: hasDirectiveNamed("httpHeader"),
    title: "Headers",
    position: { after: "metadata" },
    resolve: directiveOccurrences("httpHeader"),
    render: (values) => {
      return values
        .map((value) => `- ${escapeMDX(`\`${value.name}\``)}${value.required ? " *(required)*" : ""}`)
        .join("\n");
    },
  },
}
```

### A badge from a directive with no arguments

A decorator with an explicit `predicate` and no `resolve` still renders once when the directive is present with no arguments to carry (a _marker_ decorator) — useful for a plain presence badge.

```graphql
directive @beta on OBJECT | FIELD_DEFINITION
```

```js
const { hasDirectiveNamed } = require("@graphql-markdown/graphql");
const { Printer } = require("@graphql-markdown/printer-legacy");

{
  beta: {
    predicate: hasDirectiveNamed("beta"),
    position: { into: "tags" },
    render: (values, options) => Printer.printBadge({ text: "BETA", classname: "badge--danger" }, options),
  },
}
```

[`Printer.printBadge`](/api/printer-legacy/printer#printbadge) renders a `Badge` object the same way the printer renders its own tags. It escapes the text and falls back to the default formatter when `options.formatMDXBadge` isn't set, so prefer it to calling `options.formatMDXBadge` directly.

### Meta object

A directive naming another documented type, rendered as a link to its page. `@meta` is not `repeatable`, so `directiveOccurrence` (singular) resolves its one occurrence.

```graphql
directive @meta(type: String!) on FIELD_DEFINITION
```

```js
const { directiveOccurrence, hasDirectiveNamed } = require("@graphql-markdown/graphql");
const { escapeMDX } = require("@graphql-markdown/utils");

{
  meta: {
    predicate: hasDirectiveNamed("meta"),
    title: "Meta",
    position: { after: "code" },
    resolve: directiveOccurrence("meta"),
    render: ([value], options) => {
      const slug = encodeURIComponent(String(value.type).toLowerCase());
      return `Returned alongside the data: [${escapeMDX(`\`${value.type}\``)}](${options.basePath}/objects/${slug}).`;
    },
  },
}
```

### Response type for operations

Not every decorator needs a directive at all: `predicate` and `resolve` can just as well select and derive content from the schema's own shape. This appends each query/mutation's return type as its own SDL code block, reusing `Printer.printCode`:

```js
const { getNamedType, isOperation, isScalarType } = require("@graphql-markdown/graphql");
const { Printer } = require("@graphql-markdown/printer-legacy");

{
  responseType: {
    predicate: isOperation,
    title: "Response Type",
    position: { after: "code" },
    resolve: (type, options) => {
      const returnType = getNamedType(type.type);
      if (isScalarType(returnType)) {
        return [];
      }
      return [{ code: Printer.printCode(returnType, options) }];
    },
    render: ([value]) => value.code,
  },
}
```

`isOperation` only takes `type`, one argument fewer than `predicate`'s `(type, options)`. That is fine, since the extra argument is ignored. Any single-argument type guard from `@graphql-markdown/graphql` (`isObjectType`, `isEnumType`, …) can be passed directly as `predicate` the same way.

This mirrors the [`afterPrintCode` hook recipe](/docs/customize/hooks#display-response-types-for-operations), which rewrites the generated code block directly. Prefer the decorator when the content should be orderable via `position` or need not touch the code block. Prefer the hook when you need to intercept `printCode`'s raw output.

## Migrating from `customDirective`

Release [1.44.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.44.0) removed the `customDirective` setting in favor of `decorators`. Both use the same rendering pipeline. A decorator can select nodes with any predicate, not only a directive's presence. It can also target any section position or slot, not only a description line, a tag, or the built-in "Directives" section.

This diff converts a `customDirective` entry to two decorators:

```diff
- customDirective: {
-   auth: {
-     descriptor: (directive, node) =>
-       directiveDescriptor(directive, node, "Requires the `${requires}` role."),
-     tag: (directive) => ({ text: `@${directive.name}` }),
-   },
- },
+ decorators: {
+   authDescription: {
+     predicate: hasDirectiveNamed("auth"),
+     position: { into: "description" },
+     render: withDirective("auth", (directive, options, { type }) =>
+       escapeMDX(directiveDescriptor(directive, type, "Requires the `${requires}` role.")),
+     ),
+   },
+   authTag: {
+     predicate: hasDirectiveNamed("auth"),
+     position: { into: "tags" },
+     render: withDirective("auth", (directive, options) =>
+       Printer.printBadge(directiveTag(directive), options),
+     ),
+   },
+ },
```

What changes:

- **Escaping:** `customDirective` escaped the `descriptor` output for you. A decorator's `render` output is printed as-is, so wrap `directiveDescriptor` in `escapeMDX` (from `@graphql-markdown/utils`) as shown.
- **One decorator each:** a `customDirective` entry's `descriptor` and `tag` each become their own decorator, both gated with `predicate: hasDirectiveNamed(<same name>)`. `descriptor` targets the `description` slot, `tag` the `tags` slot.
- **No `resolve`:** `descriptor` and `tag` operate on the directive _definition_, not per-occurrence argument values, so `resolve` is not needed.

What stays the same or is new:

- `directiveDescriptor` and `directiveTag` (from `@graphql-markdown/helpers`) still work unchanged. Only the surrounding wiring changes.
- `withDirective` (also from `@graphql-markdown/helpers`) is the old implicit directive lookup, made explicit. It resolves the named directive and skips `render` when the schema does not declare it, so decorators don't repeat the `getDirectiveFromSchema` null-check by hand.
- `directiveTag` still only builds the `Badge` object (`{ text, classname }`). Turning it into Markdown is now the decorator's job, done with [`Printer.printBadge`](/api/printer-legacy/printer#printbadge) (from `@graphql-markdown/printer-legacy`). It is the badge renderer the printer uses for its own tags, so custom badges stay consistent if the configured formatter changes.
