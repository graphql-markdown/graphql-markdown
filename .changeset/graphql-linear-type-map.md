---
"@graphql-markdown/graphql": patch
---

Build the schema's type maps in linear time, and index type relations ("Returned By", "Member Of", "Implemented By") once per schema map instead of rescanning the whole schema for every type. Generating large schemas is no longer quadratic.
