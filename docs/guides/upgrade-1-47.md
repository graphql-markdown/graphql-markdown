---
sidebar_position: 98
pagination_prev: null
pagination_next: null
description: Upgrade GraphQL-Markdown to 1.47. Migrate diffMethod from the deprecated string form to the diff module object form, and install the diff module you configure.
keywords:
  - upgrade GraphQL-Markdown
  - migration guide
  - diffMethod
  - diff module
  - SCHEMA-DIFF
---

# Upgrade to 1.47

GraphQL-Markdown 1.47 makes schema change detection pluggable. [`diffMethod`](/docs/reference/settings#diffmethod) accepts a new object form — `{ module, method, options? }` — that names the diff module to load, and the string forms `SCHEMA-DIFF` and `SCHEMA-HASH` are deprecated and **no longer load any diff module**: they log a migration warning and the documentation is always regenerated. Core no longer declares `@graphql-markdown/diff` as an optional dependency, and a configured diff module that cannot be loaded now stops the generation with an error instead of skipping the check with a warning. A new package, `@graphql-markdown/diff-inspector`, provides GraphQL Inspector comparison with configurable rules.

Check this guide if you set `diffMethod` in your configuration. Projects that never set it are not affected: the default remains `NONE`, no diff module is loaded, and the documentation is always regenerated.

## ⚠️ Breaking change: the string forms no longer compare schemas

Before 1.47, `diffMethod: "SCHEMA-DIFF"` and `diffMethod: "SCHEMA-HASH"` implicitly loaded `@graphql-markdown/diff`. Since 1.47, `@graphql-markdown/diff` is loaded only when you declare it with the object form. With the string forms, no comparison is done and the documentation is always regenerated, so incremental builds silently stop skipping unchanged schemas until you migrate. A single deprecation warning is logged per run. `"NONE"` and `"FORCE"` keep working with no warning.

## Migrate `diffMethod` to the object form

The object form names the module explicitly: `module` is a package name or a path, `method` is the comparison method within the module, and `options` are passed to the module untouched. The `-d, --diff` CLI flag still takes a method name only; the object form is available in the configuration file.

| Before (string form)        | After                                                                     |
| --------------------------- | ------------------------------------------------------------------------- |
| `diffMethod: "SCHEMA-DIFF"` | `diffMethod: { module: "@graphql-markdown/diff", method: "SCHEMA-DIFF" }` |
| `diffMethod: "SCHEMA-HASH"` | `diffMethod: { module: "@graphql-markdown/diff", method: "SCHEMA-HASH" }` |
| `diffMethod: "NONE"`        | remove the setting — `NONE` is the default                                |
| `diffMethod: "FORCE"`       | `force: true`, and remove `diffMethod`                                    |

```diff title="docusaurus.config.js"
 {
   schema: "./schema.graphql",
-  diffMethod: "SCHEMA-DIFF",
+  diffMethod: { module: "@graphql-markdown/diff", method: "SCHEMA-DIFF" },
 }
```

`NONE` and `FORCE` are core settings, not module methods, so the object form rejects them: omit `diffMethod` (or keep the string `"NONE"`) to skip diffing, and use [`force`](/docs/reference/settings#force) to always regenerate.

Until you migrate, `SCHEMA-DIFF` and `SCHEMA-HASH` strings do no comparison and log this deprecation warning once per run:

```text
The string diffMethod "SCHEMA-DIFF" is deprecated and no longer loads any diff module: no schema comparison is done and the documentation is always generated. Set `diffMethod` to { module: "@graphql-markdown/diff", method: "SCHEMA-DIFF" } (and install that package) to compare schemas. See https://graphql-markdown.dev/docs/guides/upgrade-1-47
```

Migrating with the same module and method keeps your stored schema reference in [`tmpDir`](/docs/reference/settings#tmpdir): the next run compares against it as before, and nothing is regenerated for that reason alone.

In TypeScript, `ConfigOptions.diffMethod` and the generator options can now hold the object form: code which reads `diffMethod` as a string must check `typeof diffMethod === "string"` first.

## Install the diff module you configure

`@graphql-markdown/diff` is no longer a dependency of core, optional or not: install it yourself when you configure it. A module you configure with the object form that cannot be loaded now stops the generation with an error:

```text
Cannot find module '@graphql-markdown/diff' from @graphql-markdown/core: ...
```

Earlier releases logged a warning and always regenerated when the package was missing. Install the module you name in the object form:

```shell
npm install @graphql-markdown/diff
# or, for Inspector comparison with configurable rules:
npm install @graphql-markdown/diff-inspector
```

## New package: `@graphql-markdown/diff-inspector`

`@graphql-markdown/diff-inspector` wraps GraphQL Inspector with configurable rules, passed through `diffMethod.options`:

```js title="docusaurus.config.js"
diffMethod: {
  module: "@graphql-markdown/diff-inspector",
  method: "SCHEMA-DIFF",
  options: { rules: ["ignoreDescriptionChanges"] },
},
```

It supports the `SCHEMA-DIFF` method and the rule names `ignoreDescriptionChanges`, `safeUnreachable`, `suppressRemovalOfDeprecatedField`, `dangerousBreaking`, `simplifyChanges` and `ignoreDirectives` (which requires `options.config.directives`, a non-empty array of directive names). It reuses the reference storage of `@graphql-markdown/diff`, so switching from its `SCHEMA-DIFF` method does not force a regeneration. See [`diffMethod`](/docs/reference/settings#diffmethod) for the full list of options.

## `afterCheckDiffHook` receives the changes

[`afterCheckDiffHook`](/docs/reference/hooks) now receives the detected changes in `event.data.changes` when the diff module exports `getSchemaChanges`, and can override the regeneration decision through the mutable `event.output`: set it to `false` to skip regeneration for selected changes. The `event.data.schemaHasChanges` field is deprecated in favour of `event.output`. See the [hooks reference](/docs/reference/hooks) for an example, and [custom diff module](/docs/customize/custom-diff-module) to write your own diff module.

## Deprecated functions of `@graphql-markdown/core`

This section concerns you only if your code calls these functions. They keep the parameters and results they had before 1.47, so existing calls still work, but they are deprecated. No removal date is set. Their replacements take the object form of `diffMethod`:

| Deprecated                                         | Replacement                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| `hasChanges` of `diff`, resolves to a boolean      | `checkSchemaChanges`, resolves to `{ changed, changes, module }` |
| `updateSchemaReference` of `diff`                  | `refreshSchemaReference`                                         |
| `checkSchemaDifferences` of `generator`, a boolean | `getSchemaDifferences`, resolves to `{ changed, changes, ... }`  |
| `new DiffCheckEvent(data, options)`                | `new DiffCheckEvent(data, output, options)`                      |

`hasChanges`, `updateSchemaReference` and `checkSchemaDifferences` still load `@graphql-markdown/diff` when you pass a method name without a module: install it if you call them.
