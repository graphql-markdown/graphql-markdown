# rendererHelpers

## Enumerations

### CATEGORY\_STYLE\_CLASS

Defined in: [packages/core/src/rendererHelpers.ts:38](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L38)

CSS class names used for styling different categories in the generated documentation.
These are applied to the generated index metafiles for different section types.

#### Example

```typescript
// When generating API section metafiles
await generateIndexMetafile(dirPath, typeCat, {
  styleClass: CATEGORY_STYLE_CLASS.API,
});
```

#### Enumeration Members

##### API

```ts
API: "graphql-markdown-api-section";
```

Defined in: [packages/core/src/rendererHelpers.ts:42](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L42)

CSS class applied to API sections (operations)

##### DEPRECATED

```ts
DEPRECATED: "graphql-markdown-deprecated-section";
```

Defined in: [packages/core/src/rendererHelpers.ts:47](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L47)

CSS class applied to deprecated entity sections

---

### SidebarPosition

Defined in: [packages/core/src/rendererHelpers.ts:62](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L62)

Enum defining sidebar position values for ordering categories in the documentation sidebar.
Used to control the relative position of categories in the navigation.

#### Example

```typescript
// Position deprecated entities at the end of the sidebar
await generateIndexMetafile(dirPath, DEPRECATED, {
  sidebarPosition: SidebarPosition.LAST,
});
```

#### Enumeration Members

##### FIRST

```ts
FIRST: 1;
```

Defined in: [packages/core/src/rendererHelpers.ts:66](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L66)

Position at the beginning of the sidebar

##### LAST

```ts
LAST: 999;
```

Defined in: [packages/core/src/rendererHelpers.ts:71](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L71)

Position at the end of the sidebar

## Variables

### API\_GROUPS

```ts
const API_GROUPS: Required<ApiGroupOverrideType>;
```

Defined in: [packages/core/src/rendererHelpers.ts:94](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L94)

Default group names for API types and non-API types.
This constant provides the base folder structure for organizing GraphQL schema entities.
Can be overridden via ApiGroupOverrideType in configuration.

#### Example

```typescript
// Default structure
const defaultGroups = API_GROUPS;
// { operations: "operations", types: "types" }

// With custom override
const customGroups = { ...API_GROUPS, operations: "queries-and-mutations" };
```

#### See

[getApiGroupFolder](#getapigroupfolder) For usage with type categorization

---

### DEPRECATED

```ts
const DEPRECATED: "deprecated";
```

Defined in: [packages/core/src/rendererHelpers.ts:24](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L24)

Constant representing the string literal for deprecated entities.
Used for grouping deprecated schema entities when the deprecated option is set to "group".

#### Example

```typescript
// When using the deprecated grouping option
if (isDeprecated(type)) {
  const groupName = DEPRECATED;
  // Handle deprecated type
}
```

## Functions

### createLimiter()

```ts
function createLimiter(max): <T>(task) => Promise<T>;
```

Defined in: [packages/core/src/rendererHelpers.ts:182](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L182)

Creates a limiter that runs at most `max` async tasks at the same time.
Extra tasks wait in a FIFO queue until a running task settles.

#### Parameters

##### max

`number`

Maximum number of tasks running concurrently

#### Returns

A function that runs a task once a slot is free and resolves with its result

&lt;`T`&gt;(`task`) => `Promise`&lt;`T`&gt;

#### Example

```typescript
const limit = createLimiter(2);
await Promise.all(files.map((file) => limit(() => write(file))));
```

---

### getApiGroupFolder()

```ts
function getApiGroupFolder(type, groups?): string;
```

Defined in: [packages/core/src/rendererHelpers.ts:115](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L115)

Determines the appropriate folder for a GraphQL schema entity based on its type.

#### Parameters

##### type

`unknown`

The GraphQL schema entity to categorize

##### groups?

`Maybe`&lt;`boolean` \| `ApiGroupOverrideType`&gt;

Optional custom group naming configuration

#### Returns

`string`

The folder name where the entity should be placed

#### Example

```typescript
// With default groups
const folder = getApiGroupFolder(queryType); // Returns "operations"

// With custom groups
const folder = getApiGroupFolder(objectType, { operations: "queries" }); // Returns appropriate folder
```

---

### isHierarchy()

```ts
function isHierarchy(
  options,
  hierarchy,
): options is ConfigDocOptions & {
  deprecated?: Maybe<TypeDeprecatedOption>;
} & {
  force?: boolean;
  hierarchy?: Maybe<
    Partial<Record<TypeHierarchyValueType, TypeHierarchyTypeOptions>>
  >;
} & { hierarchy: TypeHierarchyObjectType };
```

Defined in: [packages/core/src/rendererHelpers.ts:162](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L162)

Type guard function that checks if the provided options include a specific hierarchy configuration.

#### Parameters

##### options

`Maybe`&lt;`RendererDocOptions`&gt;

The renderer options to check

##### hierarchy

`TypeHierarchyValueType`

The hierarchy type to check for

#### Returns

`options is ConfigDocOptions & { deprecated?: Maybe<TypeDeprecatedOption> } & { force?: boolean; hierarchy?: Maybe<Partial<Record<TypeHierarchyValueType, TypeHierarchyTypeOptions>>> } & { hierarchy: TypeHierarchyObjectType }`

True if the options contain the specified hierarchy configuration

#### Example

```typescript
if (isHierarchy(options, TypeHierarchy.FLAT)) {
  // Handle flat hierarchy structure
}
```

---

### stripNumericPrefix()

```ts
function stripNumericPrefix(folderName): string;
```

Defined in: [packages/core/src/rendererHelpers.ts:144](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/core/src/rendererHelpers.ts#L144)

Strips numeric prefix from a folder name if categorySort is enabled.
Converts folder names like "01-query" back to "query" for category identification.

This is needed when extracting category names from file paths that were created
with categorySort enabled. The regex matches leading two-digit numbers
followed by a hyphen.

#### Parameters

##### folderName

`string`

The folder name to strip (e.g., "01-query", "02-mutations")

#### Returns

`string`

The folder name without prefix (e.g., "query", "mutations")

#### Example

```typescript
stripNumericPrefix("01-query"); // Returns "query"
stripNumericPrefix("02-mutations"); // Returns "mutations"
stripNumericPrefix("objects"); // Returns "objects" (no prefix to strip)
```
