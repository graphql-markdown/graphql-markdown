---
"@graphql-markdown/core": minor
---

`beforeRenderTypeEntitiesHook` is now called before each type or operation page is rendered. It receives the type in `event.data.type`, and `event.preventDefault()` skips the page.
