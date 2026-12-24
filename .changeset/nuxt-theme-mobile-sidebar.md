---
"@graphql-markdown/nuxt-theme": patch
---

Fix the navigation menu on small screens, which could not be closed on a touch screen: it now has a close button, and closes when you follow one of its links.

If you ejected the layout, your copy does not change. Run `npx gqlmd-swizzle --component ReferenceLayout --force` to eject it again; this overwrites your changes to it.
