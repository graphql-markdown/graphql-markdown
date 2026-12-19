# const/patterns

Regular expressions and string patterns used throughout the core package.

This module centralizes all regex patterns and constants to ensure consistency
and simplify maintenance when patterns need to be updated.

## Variables

### CONFIG\_CONSTANTS

```ts
const CONFIG_CONSTANTS: object;
```

Defined in: [packages/core/src/const/patterns.ts:51](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/const/patterns.ts#L51)

String constants used for configuration parsing and defaults.

#### Type Declaration

##### DEFAULT\_GROUP

```ts
readonly DEFAULT_GROUP: "Miscellaneous";
```

Default fallback group name used when groupByDirective is configured.
Items without the grouping directive are assigned to this group.

---

### PATTERNS

```ts
const PATTERNS: object;
```

Defined in: [packages/core/src/const/patterns.ts:20](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/const/patterns.ts#L20)

Central repository of regex patterns used for configuration parsing and string transformation.

#### Type Declaration

##### DIRECTIVE\_NAME

```ts
readonly DIRECTIVE_NAME: RegExp;
```

Matches directive names with named capture groups.
Captures the directive name after the @ symbol.

Pattern: `^\@(?<directive>\w+)$`

###### Example

```ts
- "@tag" matches → directive: "tag"
- "@myDirective" matches → directive: "myDirective"
- "@" does not match
- "tag" does not match
```

##### GROUP\_BY\_DIRECTIVE

```ts
readonly GROUP_BY_DIRECTIVE: RegExp;
```

Matches group-by directive format with directive name, field, and optional fallback.
Groups: (1) directive name, (2) field name, (3) optional fallback

Pattern: `^\@(\w+)\((\w+)(?:\|=(\w+))?\)$`

###### Example

```ts
- "@tag(name)" matches → ["@tag(name)", "tag", "name", undefined]
- "@category(type|=Other)" matches → ["@category(type|=Other)", "category", "type", "Other"]
- "@tag()" does not match
- "tag(name)" does not match
```

#### Example

```typescript
import { PATTERNS } from "@graphql-markdown/core/const/patterns";

const match = PATTERNS.DIRECTIVE_NAME.exec("@myDirective");
```
