---
"@graphql-markdown/types": minor
"@graphql-markdown/core": patch
"@graphql-markdown/formatters": patch
"@graphql-markdown/printer-legacy": patch
---

Type the event received by each lifecycle hook (`GenerateIndexMetafileHook`, `RenderFilesHook`, ...) instead of `unknown`, and add `ConfigBuildHook` and `AfterRenderTypeEntitiesHook`.

⚠️ Breaking change (types only). At run time the hooks behave as before, except that the DocFX `afterRenderTypeEntitiesHook`, and the deprecated `afterRenderTypeEntitiesHook` of the MDX, MkDocs, mdBook and YARD presets, now return early when called without `filePath`, which the generator always sets.

Hooks written as `(event: unknown) => ...`, and casts to a record type such as `event as Record<string, unknown>`, still compile. The following no longer compile:

- Calling a preset hook, or a value typed with a hook type, with an `unknown` or partial event.
- Assigning a preset hook to a type taking `unknown`, such as `(event: unknown) => Promise<void>`, or reading `MDXSupportType["afterRenderTypeEntitiesHook"]` into a `RenderTypeEntitiesHook`.
- Casting an event to a type that disagrees with it, for example one declaring a field the event does not have as required (`{ data: { options: { sidebarPosition: number } } }`).

To fix them, remove the cast, or cast through `unknown`:

```ts
// before
const wrapper = (event: unknown) => preset.afterRenderFilesHook(event);

// after
import type { RenderFilesEvent } from "@graphql-markdown/types";

const wrapper = (event: RenderFilesEvent) => preset.afterRenderFilesHook(event);
// or: preset.afterRenderFilesHook(event as unknown as RenderFilesEvent)
```
