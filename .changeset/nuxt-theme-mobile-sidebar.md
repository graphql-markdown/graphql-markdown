---
"@graphql-markdown/nuxt-theme": patch
---

Fix the navigation menu on small screens, which could not be closed on a touch screen: it now has a close button, and closes when you follow one of its links. Opening or closing a group keeps the menu open. Nothing changes on large screens.

If you ejected the layout (`ReferenceLayout`), your copy does not get this fix. To get it, commit or back up your copy, update `@graphql-markdown/nuxt-theme`, then run `npx gqlmd-swizzle --component ReferenceLayout --force`. This replaces your copy with the new version: add your own changes again afterwards. If you no longer need your own copy, delete it to use the theme's layout again.
