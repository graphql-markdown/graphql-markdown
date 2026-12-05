---
"@graphql-markdown/core": patch
---

Fix `diffMethod`: the stored schema reference is now refreshed after each successful generation, so an unchanged schema is skipped again after it changed once. Previously, every run after the first schema change regenerated the documentation.
