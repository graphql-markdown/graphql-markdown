---
"@graphql-markdown/nuxt-theme": patch
---

Fix links to a section of a type, operation or directive page, such as the fields of a type, including from the search: the section heading now stops below the site header instead of behind it. This concerns sites with one page per type; the single-page reference was not affected.

If you ejected the reference page (`ReferencePage`), your copy does not get this fix. To get it, commit or back up your copy, update `@graphql-markdown/nuxt-theme`, then run `npx gqlmd-swizzle --component ReferencePage --force`. This replaces your copy with the new version: add your own changes again afterwards. If you no longer need your own copy, delete it to use the theme's page again.
