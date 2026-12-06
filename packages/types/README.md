# @graphql-markdown/types

[![Latest Version](https://img.shields.io/npm/v/@graphql-markdown/types?style=flat)](https://www.npmjs.com/package/@graphql-markdown/types)
[![JSR](https://jsr.io/badges/@graphql-markdown/types)](https://jsr.io/@graphql-markdown/types)
[![GitHub License](https://img.shields.io/github/license/graphql-markdown/graphql-markdown?style=flat)](https://raw.githubusercontent.com/graphql-markdown/graphql-markdown/main/LICENSE)

Shared TypeScript type definitions for the `@graphql-markdown` packages (`cli`, `core`, `graphql`, `helpers`, `logger`, `printer-legacy`, `telemetry`, `utils`, and the events and formatter contracts).

This package has types only and no runtime code. Use it to type-check custom formatters, decorators, or event handlers against the internal contracts.

## Installation

```shell
npm install --save-dev @graphql-markdown/types
```

## Usage

Import the types you need with `import type`:

```ts
import type { PrintTypeOptions, GraphQLSchema } from "@graphql-markdown/types";

const printType = (schema: GraphQLSchema, options: PrintTypeOptions) => {
  // ...
};
```

## Documentation

- [Formatter reference](https://graphql-markdown.dev/docs/reference/formatter)
- [Decorators reference](https://graphql-markdown.dev/docs/reference/decorators)

## License

GraphQL-Markdown packages are 100% free and open-source, under the [MIT license](https://github.com/graphql-markdown/graphql-markdown/blob/main/LICENSE).

This package is [Treeware](https://treeware.earth). If you use it in production, then we ask that you [**buy the world a tree**](https://plant.treeware.earth/graphql-markdown/graphql-markdown) to thank us for our work. By contributing to the Treeware forest, you'll be creating employment for local families and restoring wildlife habitats.
