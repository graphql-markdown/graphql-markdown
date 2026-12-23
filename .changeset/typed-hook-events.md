---
"@graphql-markdown/types": minor
"@graphql-markdown/core": patch
"@graphql-markdown/formatters": patch
"@graphql-markdown/printer-legacy": patch
---

Type the event received by each lifecycle hook (`GenerateIndexMetafileHook`, `RenderFilesHook`, ...) instead of `unknown`, and add `ConfigBuildHook`. Hooks written as `(event: unknown) => ...` still type-check; code that calls a preset hook itself must now pass the matching event.
