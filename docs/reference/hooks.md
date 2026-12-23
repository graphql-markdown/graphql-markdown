---
sidebar_position: 30
description: Reference for the GraphQL-Markdown lifecycle hooks. The list of generation and printer hooks, the order they are called in, and the page transform contract.
keywords:
  - GraphQL-Markdown hooks
  - lifecycle events
  - hook call order
  - transformRenderedPage
  - beforeComposePageTypeHook
---

# Hooks

Hooks run your code at fixed points of the generation. A formatter module exports them by name. This page lists each hook and when it runs.

For event types and signatures, see the [events API](/api/category/events) and [Type your hooks](#type-your-hooks). For worked examples, see [Hooks recipes](/docs/customize/hooks).

## Available hooks

The hooks fall into three groups: generation hooks, a page transform, and printer hooks.

## Generation hooks

The last column gives the type of the event, then the type of the hook. Annotate your function with the hook type; use the event type when you only need to type a parameter.

| Hook                              | Description                                                                                                                                                                                              | Event and hook types                                          |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `afterConfigBuildHook`            | Called once after the final configuration is resolved, before schema loading — can inspect or override resolved options (except `formatter` and `loggerModule`, which are already applied by this point) | `ConfigBuildEvent`, `ConfigBuildHook`                         |
| `beforeLoadSchemaHook`            | Called before loading the GraphQL schema                                                                                                                                                                 | `SchemaEvent`, `SchemaLoadHook`                               |
| `afterLoadSchemaHook`             | Called after loading the GraphQL schema                                                                                                                                                                  | `SchemaEvent`, `SchemaLoadHook`                               |
| `beforeCheckDiffHook`             | Called before checking schema differences                                                                                                                                                                | `DiffCheckEvent`, `DiffCheckHook`                             |
| `afterCheckDiffHook`              | Called after checking schema differences — receives the detected changes in `event.data.changes` (when the diff module reports them); can set `event.output = false` to skip regeneration                | `DiffCheckEvent`, `DiffCheckHook`                             |
| `beforeRenderRootTypesHook`       | Called before rendering root types                                                                                                                                                                       | `RenderRootTypesEvent`, `RenderRootTypesHook`                 |
| `afterRenderRootTypesHook`        | Called after rendering root types                                                                                                                                                                        | `RenderRootTypesEvent`, `RenderRootTypesHook`                 |
| `beforeRenderHomepageHook`        | Called before rendering the homepage                                                                                                                                                                     | `RenderHomepageEvent`, `RenderHomepageHook`                   |
| `afterRenderHomepageHook`         | Called after rendering the homepage                                                                                                                                                                      | `RenderHomepageEvent`, `RenderHomepageHook`                   |
| `beforeRenderTypeEntitiesHook`    | Called before rendering each type or operation page — receives the type in `event.data.type`; call `event.preventDefault()` to skip the page                                                             | `RenderTypeEntitiesEvent`, `RenderTypeEntitiesHook`           |
| `afterRenderTypeEntitiesHook`     | Called after rendering type entities                                                                                                                                                                     | `AfterRenderTypeEntitiesEvent`, `AfterRenderTypeEntitiesHook` |
| `beforeGenerateIndexMetafileHook` | Called before generating index metafiles                                                                                                                                                                 | `GenerateIndexMetafileEvent`, `GenerateIndexMetafileHook`     |
| `afterGenerateIndexMetafileHook`  | Called after generating index metafiles                                                                                                                                                                  | `GenerateIndexMetafileEvent`, `GenerateIndexMetafileHook`     |
| `afterRenderFilesHook`            | Called once after all pages have been written — receives the full pages collection                                                                                                                       | `RenderFilesEvent`, `RenderFilesHook`                         |

In `afterCheckDiffHook`, the mutable `event.output` holds the decision to regenerate the documentation (initially the result of the change check): set it to `false` to skip the generation, or to `true` to force it. The `event.data.schemaHasChanges` field is deprecated in favour of `event.output`. When the configured [diff module](/docs/customize/custom-diff-module) exports `getSchemaChanges`, the detected changes are passed in `event.data.changes` (see the [events API](/api/category/events) for the event payload); the field is `undefined` when the module does not report changes.

```js title="custom-mdx.mjs"
// Regenerate only when the diff reports breaking changes.
export const afterCheckDiffHook = async (event) => {
  const changes = event.data.changes;
  if (changes === undefined) {
    return; // the diff module does not report changes: keep the decision
  }
  const hasBreaking = changes.some(
    (change) => change.criticality.level === "BREAKING",
  );
  if (changes.length > 0 && !hasBreaking) {
    // only safe or dangerous changes: keep the current documentation
    event.output = false;
  }
};
```

The schema reference is refreshed only after a generation runs: a run skipped this way reports the same changes again on the next run.

## Page transform

A formatter can also export `transformRenderedPage`. It is not an event hook. It rewrites a page in memory, so no hook has to read the page back and write it a second time.

The function has this signature:

```ts
type TransformRenderedPageHook = (
  content: string,
  context: {
    filePath: string;
    outputDir: string;
    baseURL: string;
    linkRoot?: string;
    knownDocPaths?: ReadonlySet<string>;
  },
) => string;
```

| Argument                | Description                                                 |
| ----------------------- | ----------------------------------------------------------- |
| `content`               | The page, already prettified when the `pretty` option is on |
| `context.filePath`      | Path the page is written to                                 |
| `context.outputDir`     | Root output folder of the generated documentation           |
| `context.baseURL`       | Base URL of the generated documentation                     |
| `context.linkRoot`      | Root for documentation links, when configured               |
| `context.knownDocPaths` | Slugs of the pages rendered so far                          |

It runs on each type and operation page, after prettifying and before the single write. It returns the final content of the page. It does not run on the homepage.

## Printer hooks

| Hook                        | Description                                                                             | Event and hook types                                       |
| --------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `beforePrintCodeHook`       | Called before generating code blocks — can modify options or prevent default generation | `IPrintCodeEvent`, `PrintCodeHook`                         |
| `afterPrintCodeHook`        | Called after generating code blocks — can modify the generated output                   | `IPrintCodeEvent`, `PrintCodeHook`                         |
| `beforePrintTypeHook`       | Called before generating type documentation — can modify options or prevent default     | `IPrintTypeEvent`, `PrintTypeHook`                         |
| `afterPrintTypeHook`        | Called after generating type documentation — can modify the generated output            | `IPrintTypeEvent`, `PrintTypeHook`                         |
| `beforeComposePageTypeHook` | Called before composing type page sections — can reorder, remove, or inject sections    | `IBeforeComposePageTypeEvent`, `BeforeComposePageTypeHook` |

All hooks receive an `event` object with a `data` property containing context-specific information. The diff check and printer hooks also have an `output` property. You can modify it, except in `beforeCheckDiffHook`, where it is ignored. In `beforePrintCodeHook` and `beforePrintTypeHook`, a modified `output` is used only if the hook also calls `event.preventDefault()`.

In `beforeComposePageTypeHook`, `event.output` is the ordered list of section keys to render, and `event.data.sections` is the section content map.

## Type your hooks

The hook and event types of the tables come from `@graphql-markdown/types`. Install it as a development dependency:

```bash
npm install --save-dev @graphql-markdown/types
```

Annotate a hook with its hook type, and the event is typed:

```ts title="custom-mdx.mts"
import type {
  RenderFilesHook,
  RenderTypeEntitiesHook,
} from "@graphql-markdown/types";

export const afterRenderFilesHook: RenderFilesHook = async (event) => {
  const { outputDir, pages } = event.data;
  const written = pages.flat().filter(Boolean);
  console.log(`${written.length} pages written to ${outputDir}`);
};

export const beforeRenderTypeEntitiesHook: RenderTypeEntitiesHook = async (
  event,
) => {
  if (event.data.name.startsWith("Internal")) {
    event.preventDefault();
  }
};
```

A `before` hook and its `after` hook share the same type, with one exception: use `RenderTypeEntitiesHook` for `beforeRenderTypeEntitiesHook` and `AfterRenderTypeEntitiesHook` for `afterRenderTypeEntitiesHook`. `data.filePath` is always present in the second and optional in the first. `ConfigBuildHook` types `afterConfigBuildHook`.

`TransformRenderedPageHook`, the type of the [page transform](#page-transform), comes from the same package. Use the same release of `@graphql-markdown/types` as of your other `@graphql-markdown` packages.

A `.mts` formatter module needs no build step: Node.js 22.18 or later, the minimum GraphQL-Markdown requires, strips the types when it loads the file. Keep to syntax that can be erased (no `enum` or `namespace`), and keep the module outside `node_modules`. Node.js does not check the types: your editor or `tsc` does.

In a JavaScript module, use a JSDoc comment:

```js title="custom-mdx.mjs"
/** @type {import("@graphql-markdown/types").RenderFilesHook} */
export const afterRenderFilesHook = async (event) => {
  console.log(event.data.outputDir);
};
```

This is optional: it gives you completion in your editor.

## Call order

Generation hooks run in this order for each run. A `before` hook always runs before its matching `after` hook.

1. `afterConfigBuildHook`, once, after the configuration is resolved.
2. `beforeLoadSchemaHook`, then `afterLoadSchemaHook`.
3. `beforeCheckDiffHook`, then `afterCheckDiffHook`.
4. `beforeRenderRootTypesHook`. While root types render:
   - `beforeGenerateIndexMetafileHook` and `afterGenerateIndexMetafileHook` run for each category folder.
   - `beforeRenderTypeEntitiesHook` and `afterRenderTypeEntitiesHook` run for each type page.
5. `afterRenderRootTypesHook`.
6. `beforeRenderHomepageHook`, then `afterRenderHomepageHook`.
7. `afterRenderFilesHook`, once, after all pages are written.

Printer hooks run inside the type-entity hooks of step 4. For one type or operation page, the order is:

1. `beforePrintTypeHook`.
2. The page sections are printed. `beforePrintCodeHook` and `afterPrintCodeHook` wrap the code block.
3. `beforeComposePageTypeHook`, with every section available to reorder or hide.
4. `afterPrintTypeHook`.

The page transform runs on the finished page, before it is written.

## Semantics

- **Events.** Every hook receives an `event` with a `data` property. Call `event.preventDefault()` in `beforeRenderTypeEntitiesHook`, `beforePrintTypeHook` or `beforePrintCodeHook` to skip that page or block. Other `before` hooks cannot cancel anything.
- **Failures.** A hook error never stops the run, and the process exits `0`. Errors in `beforeRenderTypeEntitiesHook`, `afterRenderTypeEntitiesHook`, the index metafile hooks and `afterRenderFilesHook` are logged. An error in `afterRenderFilesHook` also marks the output as incomplete. Errors in the other generation hooks are ignored without a message. An error in `transformRenderedPage` is the exception: it stops generation.
- **Overriding a preset.** To change a hook a preset already exports, spread the preset exports and override it (see [Extending a preset](/docs/reference/formatter#extending-a-preset)).
