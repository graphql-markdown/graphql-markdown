---
"@graphql-markdown/changelog": minor
"@graphql-markdown/core": minor
---

Link the entities named in the schema changelog to their documentation page. A quoted name in a change message is linked only when it follows a word naming the entity kind (type, directive, interface, union, scalar, object, enum, input), or when it follows field or argument and carries a member path such as `'Project.archived'`, where the type segment is linked and the member stays plain text. Bare names after other words, such as `Default value` or `Enum value`, never link. Built-in directives, built-in scalars, introspection types, removed types and root operation types are never linked. Links are built with the printer's own link generation, so they match the page URL whatever the hierarchy, grouping, base URL or link root. Link targets are percent-encoded, and unsafe targets are refused: any scheme other than http, https or mailto, and any control character. The printer is also initialized when type pages are skipped, so the links do not depend on whether the schema changed.
