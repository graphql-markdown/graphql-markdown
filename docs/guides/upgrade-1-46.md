---
sidebar_position: 99
pagination_prev: null
pagination_next: null
description: Upgrade GraphQL-Markdown to 1.46. Regenerate with --force after settings changes, update CI caches for the new tmpDir default, and replace removed formatter hooks and PATTERNS keys.
keywords:
  - upgrade GraphQL-Markdown
  - migration guide
  - diffMethod
  - tmpDir
  - transformRenderedPage
  - groupByDirective
  - formatter
  - print-config
---

# Upgrade to 1.46

GraphQL-Markdown 1.46 changes when generation runs for projects that set `diffMethod`, moves the default `tmpDir`, checks a few settings more strictly, and removes a few exports and hooks. Most projects need no change. Check this guide if you use `diffMethod`, a custom `formatter` module, set `groupByDirective`, `hierarchy` or `deprecated` as a string in a configuration file, link to `mailto:` or other non-web URLs in schema descriptions, re-export a formatter preset's hook, use the `--config` or `-h <file>` flags, or import `PATTERNS` from `@graphql-markdown/core/const/patterns` (npm or JSR).

## Regenerate with `--force` after a settings change

With [`diffMethod`](/docs/reference/settings#diffmethod) set to `SCHEMA-DIFF` or `SCHEMA-HASH`, an unchanged schema now skips generation when the output folder already contains files. Earlier releases ran the generation every time, and only used the result of the comparison for reporting. The log tells you when a run is skipped:

```text
No changes detected in schema "./schema.graphql": documentation not regenerated. Use --force to regenerate.
```

The comparison only looks at the schema. After a change to a setting that affects the output, such as `formatter`, `hierarchy` or `groupByDirective`, the schema is unchanged and nothing is regenerated. Run the generation once with [`--force`](/docs/reference/settings#force), which empties the output folder and regenerates it:

```shell
npx docusaurus graphql-to-doc --force
```

Keep your usual command as it is: with `--force` in a script, `diffMethod` never skips anything.

Generation always runs with `diffMethod: "FORCE"` or `"NONE"` (the default), with `--force`, and with a custom [`outputAdapter`](/docs/customize/output-adapter). It also runs when the output folder is empty or missing, or when no schema reference was saved yet.

The saved reference now includes applied directives. With `SCHEMA-HASH`, or with the default `tmpDir` (which moved, see below), the first run after upgrading regenerates the documentation. With `SCHEMA-DIFF` and your own `tmpDir`, an unchanged schema can still be skipped, and the pages keep the output of the previous release. Run once with `--force` after upgrading, and after any future GraphQL-Markdown upgrade, so the pages pick up the changes of the new release.

## The default `tmpDir` moved

The schema reference used by `diffMethod` is saved in [`tmpDir`](/docs/reference/settings#tmpdir). The default moved from the shared OS temp folder (`/tmp/@graphql-markdown/docusaurus` on Linux) to a per-user cache folder, with one subfolder per output folder:

| OS      | Default location                                                                        |
| ------- | --------------------------------------------------------------------------------------- |
| Linux   | `$XDG_CACHE_HOME/graphql-markdown/diff/<id>` (or `~/.cache/graphql-markdown/diff/<id>`) |
| macOS   | `~/Library/Caches/graphql-markdown/diff/<id>`                                           |
| Windows | `%LOCALAPPDATA%\graphql-markdown\diff\<id>`                                             |

`<id>` is the first 16 characters of the SHA-256 hash of the resolved output folder, so it stays the same as long as the output folder's absolute path does. A CI runner that checks out to a different path each time gets a new `<id>`, and nothing is skipped: set `tmpDir` there.

A CI cache of the old path is now empty. Earlier releases never skipped generation, so this changes nothing until you rely on `diffMethod` in CI. To skip unchanged schemas there, cache both the reference folder and the generated pages: an empty output folder always regenerates. The simplest setup is to set `tmpDir` to a folder in the workspace:

```diff title=".graphqlrc.js"
 module.exports = {
   schema: "./schema.graphql",
   extensions: {
     "graphql-markdown": {
       diffMethod: "SCHEMA-HASH",
+      tmpDir: ".cache/graphql-markdown",
     },
   },
 };
```

```diff title=".github/workflows/docs.yml"
       - uses: actions/cache@v4
         with:
-          path: /tmp/@graphql-markdown/docusaurus
+          path: |
+            .cache/graphql-markdown
+            docs/api
           key: graphql-markdown-${{ hashFiles('schema.graphql') }}
```

The default folder is checked before use: it must be a real folder, owned by the current user, and not writable by the group or by others (its two parent folders are checked the same way). If the check fails, a warning is logged and the schema is treated as changed. A folder of yours that others can write to is first restricted to your user, and its saved reference is cleared. A folder you set with `tmpDir` is used as is, without these checks.

In a container without a writable home folder, or running as a user that does not own it, the default folder fails the check: a warning is logged on each run and nothing is skipped. Set `tmpDir` to a writable folder there.

## `groupByDirective` strings in configuration files

This only affects projects that set [`groupByDirective`](/docs/reference/settings#groupbydirective) as a string, such as `"@doc(category|=Common)"`, in a configuration file or in framework options. The object form, and the string on the command line, work as before.

Earlier releases ignored that string, so the documentation was generated without groups. 1.46 applies it: pages move into one folder per category, so their URLs change. The pages at the old location are not deleted: run once with [`--force`](/docs/reference/settings#force) to empty the output folder and regenerate it (see [changing grouping on an existing output](/docs/guides/group-by-directive#changing-grouping-on-an-existing-output)). Check the links that point to these pages, or remove the setting to keep the previous layout.

A string that does not match the `@directive(field|=fallback)` format now stops generation with an error:

```text
Error: Invalid "doc(category)"
```

See [documentation categories](/docs/guides/group-by-directive) for the format.

## A `formatter` that cannot be loaded stops generation

If the [`formatter`](/docs/reference/settings#formatter) module can't be imported, for example because of a typo in the package name or path, generation now stops with an error. Earlier releases logged a warning and generated the pages with the default formatter, so the mistake was easy to miss:

```text
Error: Cannot load formatter "./my-formater.mjs": Cannot find module '…/my-formater.mjs'
```

Fix the package name or the path. A relative path is resolved from the folder you run the command in.

## Invalid `hierarchy` and `deprecated` values

A value of [`printTypeOptions.hierarchy`](/docs/reference/settings#printtypeoptions) or `printTypeOptions.deprecated` that is not one of the documented options now stops generation. Earlier releases silently used the default (`api` and `default`). This applies to the CLI flags (`--hierarchy`, `--deprecated`) and to configuration files:

```text
Error: Invalid "hierarchy" value "entty": expected api, entity or flat.
Error: Invalid "deprecated" value "grup": expected default, group or skip.
```

Values are still case-insensitive, and an empty value still means the default. Fix the typo, or remove the setting to keep the default.

## Links in descriptions

In schema descriptions, only `http` and `https` URLs and links without a scheme (relative or absolute paths, `#anchors`) become links. A link with any other scheme, such as `mailto:`, `javascript:` or `data:`, is rendered as plain text. The check also applies inside code spans and code blocks, so a code sample containing `](word:...)` gets a `\` before the `]`: `` `a[0](name: x)` `` shows as `` `a[0\](name: x)` ``. MDX and other renderers disagree on where code ends, so code is not trusted. Update the description if you need a working link, for example by using an `https` URL.

```diff title="schema.graphql"
 """
-Contact [support](mailto:support@example.com).
+Contact [support](https://example.com/support).
 """
```

## Nuxt regenerates the pages in `nuxt dev`

With the Nuxt theme, `nuxt dev` now regenerates the pages in-process when the schema changes ([reload on schema changes](/docs/guides/nuxt#reload-on-schema-changes)). For an existing project:

- A remote schema is polled every 60 seconds while `nuxt dev` runs. Check the endpoint's rate limits and the token you use.
- Each run writes its pages through an in-memory stage, then saves only the changed ones. A formatter hook that reads or writes pages directly on disk sees missing or stale pages: use `event.data.outputAdapter` instead.
- If `nuxt.config.ts` still lists the schema in `watch` (as earlier scaffolded projects did), a schema change both restarts Nuxt and regenerates the pages. Remove that entry.
- `diffMethod` never skips a run in `nuxt dev`.

To keep the previous behaviour, turn it off:

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  gqlmdGenerate: { watch: false },
});
```

## Formatter presets rewrite pages in memory

The `mdx`, `mkdocs`, `mdbook` and `yard` presets of `@graphql-markdown/formatters` now rewrite pages with `transformRenderedPage`. Their `afterRenderTypeEntitiesHook` export is deprecated and will be removed in a future version. The `docfx` preset now also exports `transformRenderedPage`, which rewrites `uid` values and links. Its `afterRenderTypeEntitiesHook` only maintains `toc.yml`. A custom DocFX formatter that picks exports by name must export both.

A custom formatter that imports, re-exports or calls one of these hooks by name keeps working: the deprecated hook reads the written page, applies `transformRenderedPage` and writes it back, and logs a warning once per run:

```text
"afterRenderTypeEntitiesHook" from "@graphql-markdown/formatters/mkdocs" is deprecated and will be removed in a future version. Use "transformRenderedPage" instead.
```

Export `transformRenderedPage` instead, so the page is rewritten in memory before it is written. A formatter that exports a `transformRenderedPage` of its own, uses the preset as is, spreads `createMDXFormatter()` or uses `export *` from the preset runs `transformRenderedPage` only: the deprecated hook is skipped, so pages are not rewritten twice, and no warning is shown. If a formatter that spreads `createMDXFormatter()` did not rewrite pages before, its link URLs now change to the preset's format.

```diff title="custom-formatter.js"
-export { afterRenderTypeEntitiesHook } from "@graphql-markdown/formatters/mkdocs";
+export { transformRenderedPage } from "@graphql-markdown/formatters/mkdocs";
```

Upgrade `@graphql-markdown/formatters` 1.5 together with `@graphql-markdown/core` 1.29 or later (`@graphql-markdown/cli` 1.4, `@graphql-markdown/docusaurus` 1.40). With an older core, the presets rewrite pages through the deprecated hook and log the deprecation warning.

`transformRenderedPage(content, context)` receives the page content and a context with `filePath`, `outputDir`, `baseURL`, and optionally `linkRoot` and `knownDocPaths`. It returns the final content of the page. It runs on each type and operation page after prettifying and before the page is written, so no hook has to read the page back from disk. See [page transform](/docs/reference/hooks#page-transform) for the full signature, and [extending a preset](/docs/reference/formatter#extending-a-preset) for how to override preset exports. An error thrown by `transformRenderedPage` stops the generation; errors in the preset hooks it replaces were only logged.

## Deprecated CLI flags

These flags still work in 1.46 and log a warning once. They will be removed in a future minor release.

`--config` printed the configuration instead of generating the documentation. Use [`gqlmd config show`](/docs/reference/settings#gqlmd-config-show), or [`--print-config`](/docs/reference/settings#--print-config) with Docusaurus:

```diff
- npx gqlmd graphql-to-doc --config
+ npx gqlmd config show
```

```diff
- npx docusaurus graphql-to-doc --config
+ npx docusaurus graphql-to-doc --print-config --format json
```

`-h` now shows the command help, like every other command. `-h <file>` still sets the homepage for now; use [`--homepage <file>`](/docs/reference/settings#homepage):

```diff
- npx gqlmd graphql-to-doc -h ./docs/home.md
+ npx gqlmd graphql-to-doc --homepage ./docs/home.md
```

## API changes

The regular expressions below were removed from `PATTERNS` in `@graphql-markdown/core/const/patterns` (`jsr:@graphql-markdown/core/const/patterns` on JSR). If you use one of them, keep the import for the keys that remain and define the removed ones in your own code:

| Removed key               | Old regular expression    |
| ------------------------- | ------------------------- |
| `WORD_BOUNDARY`           | `/[^0-9A-Za-z]+/g`        |
| `CASE_TRANSITION`         | `/([a-z]+\|\d+)([A-Z])/g` |
| `LETTER_DIGIT_TRANSITION` | `/([a-z]+)(\d)/g`         |
| `DIGIT_LETTER_TRANSITION` | `/(\d+)([a-z])/g`         |
| `NUMERIC_PREFIX`          | `/^\d{2}-/`               |

```diff
  import { PATTERNS } from "jsr:@graphql-markdown/core/const/patterns";

+ const NUMERIC_PREFIX = /^\d{2}-/;
+
  const group = PATTERNS.GROUP_BY_DIRECTIVE;
- const prefix = PATTERNS.NUMERIC_PREFIX;
+ const prefix = NUMERIC_PREFIX;
```

When `diffMethod` skips a run, only `afterConfigBuildHook` and the schema load and diff hooks run: the render hooks (`afterRenderRootTypesHook`, `afterRenderFilesHook`, …) don't. A hook that maintains files outside the output folder on every run should not rely on running each time.

If you call `checkSchemaChanges` from `@graphql-markdown/diff` yourself, it no longer saves the reference when none exists: it reports a change. Call `updateSchemaReference` after a successful generation to save it.
