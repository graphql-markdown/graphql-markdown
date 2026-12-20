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

GraphQL-Markdown 1.47 makes schema change detection pluggable. [`diffMethod`](/docs/reference/settings#diffmethod) accepts a new object form — `{ module, method, options? }` — that names the diff module to load, and module method strings such as `SCHEMA-DIFF` are deprecated: they still work, but log a migration warning. Core no longer declares `@graphql-markdown/diff` as an optional dependency, and a configured diff module that cannot be loaded now stops the generation with an error instead of skipping the check with a warning. A new package, `@graphql-markdown/diff-inspector`, provides GraphQL Inspector comparison with configurable rules.

Check this guide if you set `diffMethod` in your configuration. Projects that never set it are not affected: the default remains `NONE`, no diff module is loaded, and the documentation is always regenerated.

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

Until you migrate, the string form keeps working. Core maps any value other than `NONE` and `FORCE` to `{ module: "@graphql-markdown/diff", method: "<value>" }`; `SCHEMA-DIFF` and `SCHEMA-HASH` also log a deprecation warning with a migration hint:

```text
The string diffMethod "SCHEMA-DIFF" implicitly loads the @graphql-markdown/diff module. This is deprecated: set `diffMethod` to the object form, e.g. { module: "@graphql-markdown/diff", method: "SCHEMA-DIFF" }, or configure another diff module.
```

Migrating with the same module and method keeps your stored schema reference in [`tmpDir`](/docs/reference/settings#tmpdir): the next run compares against it as before, and nothing is regenerated for that reason alone.

## Install the diff module you configure

`@graphql-markdown/diff` remains an optional peer dependency of core, used only by the deprecated string form. A module you configure with the object form that cannot be loaded now stops the generation with an error:

```text
Cannot find module '@graphql-markdown/diff' from @graphql-markdown/core: ...
```

Earlier releases logged a warning and always regenerated when the package was missing; the deprecated string form still does. If you keep the deprecated string form, install `@graphql-markdown/diff` explicitly. If you migrate to the object form, install the module you name:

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
