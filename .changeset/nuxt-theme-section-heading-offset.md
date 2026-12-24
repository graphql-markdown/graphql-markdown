---
"@graphql-markdown/nuxt-theme": patch
---

Fix section links on type pages: the heading now stops below the site header instead of behind it.

If you ejected the reference page (`ReferencePage`), your copy does not get this fix. To get it, commit or back up your copy, update `@graphql-markdown/nuxt-theme`, then run `npx gqlmd-swizzle --component ReferencePage --force`. This replaces your copy with the new version: add your own changes again afterwards. If you no longer need your own copy, delete it to use the theme's page again.
