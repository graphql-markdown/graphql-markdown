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
---

# Upgrade to 1.46

GraphQL-Markdown 1.46 changes when generation runs for projects that set `diffMethod`, moves the default `tmpDir`, and removes a few exports and hooks. Most projects need no change. Check this guide if you use `diffMethod`, set `groupByDirective` as a string in a configuration file, link to `mailto:` or other non-web URLs in schema descriptions, re-export a formatter preset's hook, or import `PATTERNS` from `@graphql-markdown/core/const/patterns` (npm or JSR).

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

The `mdx`, `mkdocs`, `mdbook` and `yard` presets of `@graphql-markdown/formatters` no longer export `afterRenderTypeEntitiesHook`. They export `transformRenderedPage` instead. The `docfx` preset now also exports `transformRenderedPage`, which rewrites `uid` values and links. Its `afterRenderTypeEntitiesHook` only maintains `toc.yml`. A custom DocFX formatter that picks exports by name must export both.

A custom formatter that imports or re-exports one of these hooks by name now fails to load, and generation stops with an error `Cannot load formatter "<name>": ...`. Export `transformRenderedPage` instead. A formatter that calls the hook behind a check, such as `preset.afterRenderTypeEntitiesHook?.(event)`, does not fail, but the call now does nothing. A formatter that spreads `createMDXFormatter()` now gets `transformRenderedPage` from the factory, so it rewrites links like the preset. If it did not rewrite pages before (no guarded hook call), its link URLs now change to the preset's format. Otherwise export `transformRenderedPage` yourself. A formatter that uses `export *` from the preset picks up the new export without any change.

```diff title="custom-formatter.js"
-export { afterRenderTypeEntitiesHook } from "@graphql-markdown/formatters/mkdocs";
+export { transformRenderedPage } from "@graphql-markdown/formatters/mkdocs";
```

`@graphql-markdown/formatters` 1.5 needs `@graphql-markdown/core` 1.29 or later (`@graphql-markdown/cli` 1.4, `@graphql-markdown/docusaurus` 1.40): upgrade them together. With an older core, the presets stop rewriting pages and no error is shown.

`transformRenderedPage(content, context)` receives the page content and a context with `filePath`, `outputDir`, `baseURL`, and optionally `linkRoot` and `knownDocPaths`. It returns the final content of the page. It runs on each type and operation page after prettifying and before the page is written, so no hook has to read the page back from disk. See [page transform](/docs/reference/hooks#page-transform) for the full signature, and [extending a preset](/docs/reference/formatter#extending-a-preset) for how to override preset exports. An error thrown by `transformRenderedPage` stops the generation; errors in the preset hooks it replaces were only logged.

## A formatter that cannot be loaded

When the `formatter` module cannot be imported, for example a wrong path or a module that imports something that no longer exists, generation still falls back to the default formatter, as in earlier releases. The warning now says this fallback is deprecated:

```text
Cannot load formatter "./my-formatter.js": <import error>. Falling back to the default formatter is deprecated: a formatter that cannot be loaded will stop generation in a future version.
```

Fix the formatter path or its imports. A future version will stop generation with this error instead of falling back.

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
