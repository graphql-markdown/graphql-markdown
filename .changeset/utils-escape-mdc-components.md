---
"@graphql-markdown/utils": patch
"@graphql-markdown/nuxt-theme": patch
---

Schema text can no longer inject MDC components (`::name` blocks, inline `:name`) into Nuxt Content / Docus sites. Such colons are written as `&#x003A;`, which renders as `:`. Emoji shortcodes like ` :smile:` in descriptions now render literally.

```md
<!-- before: rendered as a live component -->

::iframe

<!-- after: rendered as plain text "::iframe" -->

&#x003A;:iframe
```
