---
sidebar_position: 98
pagination_prev: null
pagination_next: null
description: Upgrade GraphQL-Markdown to 1.47. Migrate diffMethod from the deprecated string form to the diff module object form, and install the diff module you configure. Move to the new @graphql-markdown/core import paths.
keywords:
  - upgrade GraphQL-Markdown
  - migration guide
  - diffMethod
  - diff module
  - SCHEMA-DIFF
  - "@graphql-markdown/core import paths"
---

# Upgrade to 1.47

GraphQL-Markdown 1.47 makes schema change detection pluggable. [`diffMethod`](/docs/reference/settings#diffmethod) accepts a new object form — `{ module, method, options? }` — that names the diff module to load, and the string forms `SCHEMA-DIFF` and `SCHEMA-HASH` are deprecated and **no longer load any diff module**: they log a migration warning and the documentation is always regenerated. Core no longer declares `@graphql-markdown/diff` as an optional dependency, and a configured diff module that cannot be loaded now stops the generation with an error instead of skipping the check with a warning. A new package, `@graphql-markdown/diff-inspector`, provides GraphQL Inspector comparison with configurable rules.

Check this guide if:

- you set `diffMethod` in your configuration: read the sections below;
- your code imports modules of `@graphql-markdown/core` by their path: read [the new import paths](#new-import-paths);
- your code calls `hasChanges`, `updateSchemaReference`, `checkSchemaDifferences` or `new DiffCheckEvent(...)`: read [the deprecated functions](#deprecated-functions-of-graphql-markdowncore).

Other projects are not affected: `diffMethod` defaults to `NONE`, no diff module is loaded, and the documentation is always regenerated.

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

## New import paths

This section concerns you only if your code imports a module of `@graphql-markdown/core` by its path, such as `@graphql-markdown/core/renderer`. Settings and the `gqlmd` command are not affected. Check your scripts, custom formatters and hook modules, and any JavaScript configuration file that imports from `@graphql-markdown/core/...`. This applies to the npm package; on JSR, only the package root and `./const/patterns` are exported, so import from `@graphql-markdown/core`.

The source files of the package are now grouped in folders. The old paths still work and log no warning, but they are deprecated. No removal date is set. Move to the new paths when you upgrade. The new paths do not exist before 1.47: if your code must also support an earlier version, keep the old paths for now, or import from the package root. If the package root exports the name you need, import it from `@graphql-markdown/core`: the root does not depend on folders. From 1.47, only the paths listed in the `exports` map of the package's `package.json` can be imported: any other file is internal, and importing it fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`.

| Deprecated path                          | New path                                       | Available from the package root |
| ---------------------------------------- | ---------------------------------------------- | ------------------------------- |
| `@graphql-markdown/core/config`          | `@graphql-markdown/core/config/index`          | `buildConfig`                   |
| `@graphql-markdown/core/diff`            | `@graphql-markdown/core/diff/index`            | _none_ (use the new path)       |
| `@graphql-markdown/core/event-emitter`   | `@graphql-markdown/core/events/emitter`        | `getEvents`, `resetEvents`      |
| `@graphql-markdown/core/event-handlers`  | `@graphql-markdown/core/events/handlers`       | `registerMDXEventHandlers`      |
| `@graphql-markdown/core/event-map`       | `@graphql-markdown/core/events/map`            | `EVENT_CALLBACK_MAP`            |
| `@graphql-markdown/core/graphql-config`  | `@graphql-markdown/core/config/graphql-config` | _none_ (use the new path)       |
| `@graphql-markdown/core/options/builder` | `@graphql-markdown/core/config/builder`        | _none_ (use the new path)       |
| `@graphql-markdown/core/printer`         | `@graphql-markdown/core/render/printer`        | _none_ (use the new path)       |
| `@graphql-markdown/core/renderer`        | `@graphql-markdown/core/render/renderer`       | _none_ (use the new path)       |
| `@graphql-markdown/core/rendererHelpers` | `@graphql-markdown/core/render/helpers`        | _none_ (use the new path)       |

For example, with `buildConfig`, which the root exports:

```diff
-import { buildConfig } from "@graphql-markdown/core/config";
+import { buildConfig } from "@graphql-markdown/core";
```

When the root does not export the name, change the path only:

```diff
-import { getRenderer } from "@graphql-markdown/core/renderer";
+import { getRenderer } from "@graphql-markdown/core/render/renderer";
```

## Deprecated functions of `@graphql-markdown/core`

This section concerns you only if your code calls these functions or creates a `DiffCheckEvent`. Existing calls still work, with the parameters and results they had before 1.47, but these forms are deprecated. No removal date is set.

**Install `@graphql-markdown/diff` if you call these functions with a method name: core no longer installs it.** Without it, `hasChanges` and `checkSchemaDifferences` log a warning and resolve to `true`, so everything is regenerated, and `updateSchemaReference` logs a warning and saves no reference.

| Deprecated                                                                                       | Replacement                                                                                               |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `hasChanges` from `@graphql-markdown/core/diff`, resolves to a boolean                           | `checkSchemaChanges` from `@graphql-markdown/core/diff/index`, resolves to `{ changed, changes, module }` |
| `updateSchemaReference` from `@graphql-markdown/core/diff`                                       | `refreshSchemaReference` from `@graphql-markdown/core/diff/index`                                         |
| `checkSchemaDifferences` from `@graphql-markdown/core/generator`, resolves to a boolean          | `getSchemaDifferences` from `@graphql-markdown/core/generator`, resolves to `{ changed, changes, ... }`   |
| `new DiffCheckEvent(data, options)`, `DiffCheckEvent` from `@graphql-markdown/core/events/index` | `new DiffCheckEvent(data, output, options)`                                                               |

The replacements take the object form of `diffMethod`:

```ts
// Before
import { hasChanges } from "@graphql-markdown/core/diff";

if (await hasChanges(schema, tmpDir, "SCHEMA-DIFF")) {
  await generate();
}
```

```ts
// After
import { checkSchemaChanges } from "@graphql-markdown/core/diff/index";

const { changed } = await checkSchemaChanges(schema, tmpDir, {
  module: "@graphql-markdown/diff",
  method: "SCHEMA-DIFF",
});
if (changed) {
  await generate();
}
```

The replacements return an object, which is always truthy: test its `changed` property. Unlike `hasChanges`, `checkSchemaChanges` throws if the diff module cannot be loaded.

Unlike the `diffMethod` setting, where the strings `"SCHEMA-DIFF"` and `"SCHEMA-HASH"` no longer compare anything, these functions still accept a method name and load `@graphql-markdown/diff` for it.
