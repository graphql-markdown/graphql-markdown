---
sidebar_position: 10
description: Understand how GraphQL-Markdown transforms your GraphQL schema into comprehensive Markdown documentation through parsing, rendering, and output.
keywords:
  - GraphQL-Markdown architecture
  - documentation generation
  - schema parsing
  - MDX rendering
  - how it works
---

# How it works

GraphQL-Markdown reads your schema and writes one MDX file per type and operation. Publish the files with Docusaurus or any MDX framework.

## Pipeline

![GraphQL-Markdown pipeline: a schema from local files, a remote endpoint or source code is parsed and printed into Markdown or MDX pages for your framework, shaped by decorators, hooks and a formatter](/img/docs/pipeline.svg)

### Input

The input is a GraphQL schema like this one:

```graphql
type User {
  """
  User's unique identifier
  """
  id: ID!
  """
  User's full name
  """
  name: String!
  """
  List of posts authored by this user
  """
  posts: [Post!]
}

type Post {
  id: ID!
  title: String!
  author: User!
}

type Query {
  getUser(id: ID!): User
  getPosts: [Post!]!
}
```

### Output

GraphQL-Markdown writes one file per type or operation. For example, it writes this `objects/user.mdx` for the `User` type:

```mdx
---
id: user
title: User
---

# User

Object Type

## Fields

| Name    | Type                                    | Description                         |
| ------- | --------------------------------------- | ----------------------------------- |
| `id`    | `ID!`                                   | User's unique identifier            |
| `name`  | `String!`                               | User's full name                    |
| `posts` | [`[Post!]`](/docs/graphql/objects/post) | List of posts authored by this user |

## Returned by

[`getUser`](/docs/graphql/queries/get-user)
```

The page links `Post` to its own page and lists `getUser` under "Returned by". GraphQL-Markdown builds both from the schema graph.

## What gets generated

| Output           | Description                      |
| ---------------- | -------------------------------- |
| `objects/`       | One file per Object type         |
| `inputs/`        | One file per Input type          |
| `queries/`       | One file per Query field         |
| `mutations/`     | One file per Mutation field      |
| `subscriptions/` | One file per Subscription field  |
| `enums/`         | One file per Enum type           |
| `interfaces/`    | One file per Interface type      |
| `unions/`        | One file per Union type          |
| `scalars/`       | One file per Scalar type         |
| `_category_.yml` | Sidebar metadata for each folder |

## Customization

The pipeline has four extension points. Each works at a different level, so pick the one that matches what you want to change.

| Extension point                                  | Changes                                                | Reach for it when                                                          |
| ------------------------------------------------ | ------------------------------------------------------ | -------------------------------------------------------------------------- |
| [Formatter](/docs/reference/formatter)           | How each piece of a page is printed (MDX, links, tags) | Your framework needs a different syntax, or you want your own components   |
| [Decorators](/docs/customize/decorators)         | What sections a page contains and where they sit       | You want to add, remove or reorder content on a page                       |
| [Hooks](/docs/customize/hooks)                   | The pipeline at its lifecycle events                   | You need to run code before or after loading, rendering or composing       |
| [Output adapter](/docs/customize/output-adapter) | Where the generated files are written                  | You want the pages in an object store, a CMS or memory instead of a folder |

### Which one to choose

Start from the smallest one that does the job.

- If the content is right but the syntax is wrong for your framework, use a formatter. It runs while the text is printed, so it sees one element at a time.
- If the syntax is right but a page needs another section, use a decorator. It works on the page structure, not on the text.
- If you need to act on the pipeline itself, such as logging, validating or post-processing, use a hook. Hooks run around each stage and don't change how pages are printed.
- If only the destination changes, use an output adapter. Everything before the write stays the same.

They combine well. A formatter can print the page for your framework, a decorator can add a section, and an adapter can store the result.

To see the full output in action, browse the [live examples](/examples/default).
