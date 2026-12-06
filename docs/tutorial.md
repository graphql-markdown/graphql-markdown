---
sidebar_position: 25
description: Follow one path from an empty folder to a running GraphQL API reference site. Scaffold a Nuxt site, group types with a directive, and add examples.
keywords:
  - GraphQL-Markdown tutorial
  - GraphQL documentation tutorial
  - create-graphql-markdown-docs
  - Nuxt
  - documentation categories
  - example directive
  - getting started
---

# Document your first GraphQL API

In this tutorial, you create a GraphQL API reference site and shape it with two schema directives. It takes about ten minutes.

You need Node.js 22.18 or above (check with `node -v`) and a terminal. The tutorial uses `npm`. You can use `yarn`, `pnpm` or `bun` instead.

## 1. Create the site

Run the scaffolder. It creates a Nuxt site with an example schema and asks nothing:

```shell
npm create graphql-markdown-docs@latest -- --yes --framework nuxt --dir my-api-docs
```

**Expected result:** the terminal prints `Project created successfully!` and the next steps. The new `my-api-docs` folder holds these files:

- `schema/example.graphql`: the example GraphQL schema.
- `generate-docs.ts`: the GraphQL-Markdown settings.
- `nuxt.config.ts`: the Nuxt configuration.

## 2. Start the dev server

```shell
cd my-api-docs
npm install
npm run dev
```

**Expected result:** the terminal prints a line like `12 pages generated` and a local URL. Open it in your browser (by default `http://localhost:3000`). You see the landing page. Open `/api-reference` for the generated reference: a `Query` section with `user` and `users`, and a `User` type with its fields.

The pages are Markdown files in `content/api-reference`. The dev server regenerates them whenever you save `schema/example.graphql` or `generate-docs.ts`, so you never run a separate generate command.

## 3. Group types with a directive

By default, types are listed by kind. A directive can group them into categories instead.

**a.** Declare a `@doc` directive at the top of `schema/example.graphql`, and use it on the `DateTime` scalar and the `User` type:

```graphql title="schema/example.graphql"
directive @doc(category: String) on OBJECT | SCALAR | FIELD_DEFINITION

scalar DateTime @doc(category: "Basics")

type User @doc(category: "Accounts") {
  # ...fields unchanged
}
```

**b.** Tell GraphQL-Markdown which directive to read. Add `groupByDirective` to `generate-docs.ts`:

```ts title="generate-docs.ts"
import { createGenerateDocs } from "@graphql-markdown/nuxt-theme/generate";

export const generate = createGenerateDocs({
  schema: "./schema/example.graphql",
  groupByDirective: { directive: "doc", field: "category", fallback: "Common" },
});
```

**Expected result:** after you save, the reference has three groups: `Accounts` holds `User`, `Basics` holds `DateTime`, and `Common` holds everything without a `@doc` directive, such as the queries. The generated files move to `content/api-reference/accounts`, `basics` and `common`.

The `fallback` value names the group for types without the directive. See [documentation categories](/docs/guides/group-by-directive) for more ways to use it.

## 4. Add an example

Declare an `@example` directive, and use it on `User`. No settings change is needed.

```graphql title="schema/example.graphql"
directive @example(value: String) on OBJECT | FIELD_DEFINITION

type User
  @doc(category: "Accounts")
  @example(value: "{ \"id\": \"1\", \"name\": \"Ada\" }") {
  # ...fields unchanged
}
```

**Expected result:** the `User` page has a new `Example` section with your value. Examples work on fields and other types too. See [examples](/docs/guides/examples).

## Where next

You now have a running site with grouped types and examples. Continue with the page that fits your goal:

- Bring your own schema: [schema loading](/docs/guides/schema-loading).
- Learn the Nuxt site's features: [Nuxt guide](/docs/guides/nuxt).
- Understand what happens when you generate: [how it works](/docs/explanation/how-it-works).
- Change the output: [customize](/docs/customize/hooks) with hooks, decorators, a formatter or an output adapter.
- Look up every setting: [settings reference](/docs/reference/settings).
- Prefer another framework: [integration with frameworks](/docs/guides/other-frameworks).
