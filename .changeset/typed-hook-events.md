---
"@graphql-markdown/types": minor
"@graphql-markdown/core": patch
"@graphql-markdown/formatters": patch
"@graphql-markdown/printer-legacy": patch
---

Type the event received by each lifecycle hook (`GenerateIndexMetafileHook`, `RenderFilesHook`, ...) instead of `unknown`, and add `ConfigBuildHook` and `AfterRenderTypeEntitiesHook`.

⚠️ Breaking change (types only). JavaScript hooks are not affected, unless you type-check them (`checkJs` or `// @ts-check`). At run time the hooks behave as before, except that the DocFX `afterRenderTypeEntitiesHook`, and the deprecated `afterRenderTypeEntitiesHook` of the MDX, MkDocs, mdBook and YARD presets, now return early when called without `filePath`, which the generator always sets.

Hooks written as `(event: unknown) => ...`, and casts to a record type such as `event as Record<string, unknown>`, still compile. The following no longer compile:

- Calling a preset hook, or a value typed with a hook type, with an `unknown` or partial event.
- Assigning a preset hook to a type taking `unknown`, such as `(event: unknown) => Promise<void>`, or reading `MDXSupportType["afterRenderTypeEntitiesHook"]` into a `RenderTypeEntitiesHook`.
- Casting an event to a type with a required field that the event does not have, or has with another type (`{ data: { options: { sidebarPosition: number } } }`), including a nested value cast to a record (`{ data: { pages: Record<string, unknown>[][] } }`).
- Calling core's `new RenderFilesEvent` with `unknown` pages or, with `strict`, `new RenderRootTypesEvent` with `unknown` root types.
- With `strict` only: using a value typed with one hook type for another hook (a `RenderFilesHook` as `afterRenderHomepageHook`).

To fix them:

- Calling a preset hook: type your parameter with the event type, as below. For a partial event, for example in a test, use `event as unknown as RenderFilesEvent`.
- Assigning a preset hook: use the matching hook type instead of `(event: unknown) => Promise<void>`. For `afterRenderTypeEntitiesHook`, use `AfterRenderTypeEntitiesHook`, not `RenderTypeEntitiesHook`.
- Casting an event: remove the cast. If you need it, cast through `unknown`.
- Creating a core event: pass data of the event's type (`RenderFilesEventData` or `RenderRootTypesEventData`, from `@graphql-markdown/types`), or cast it through `unknown`.
- Using one hook's type for another: annotate the value with the type of the hook it is used for (`RenderHomepageHook` for `afterRenderHomepageHook`).

The [hooks reference](https://graphql-markdown.dev/docs/reference/hooks#type-your-hooks) lists the type of each hook.

```ts
// before
const wrapper = (event: unknown) => preset.afterRenderFilesHook(event);

// after
import type { RenderFilesEvent } from "@graphql-markdown/types";

const wrapper = (event: RenderFilesEvent) => preset.afterRenderFilesHook(event);
```
