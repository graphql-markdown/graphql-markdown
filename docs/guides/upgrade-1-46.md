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

GraphQL-Markdown 1.46 changes when generation runs for projects that set `diffMethod`, moves the default `tmpDir`, and removes a few exports and hooks. Most projects need no change. Check your `diffMethod` and CI cache settings, any custom formatter that re-exports a preset hook, and any code that imports `PATTERNS` from the JSR package.

## Regenerate with `--force` after a settings change

With [`diffMethod`](/docs/reference/settings#diffmethod) set to `SCHEMA-DIFF` or `SCHEMA-HASH`, an unchanged schema now skips generation when the output folder already contains files. Earlier releases ran the generation every time, and only used the result of the comparison for reporting. The log tells you when a run is skipped:

```text
No changes detected in schema "./schema.graphql": documentation not regenerated. Use --force to regenerate.
```

The comparison only looks at the schema. After a change to a setting that affects the output, such as `formatter`, `hierarchy` or `groupByDirective`, the schema is unchanged and nothing is regenerated. Run the generation once with [`--force`](/docs/reference/settings#force):

```diff
- npx docusaurus graphql-to-doc
+ npx docusaurus graphql-to-doc --force
```

Generation always runs with `diffMethod: "FORCE"` or `"NONE"` (the default), with `--force`, and with a custom [`outputAdapter`](/docs/customize/output-adapter). It also runs when the output folder is empty or missing, or when no schema reference was saved yet.

The saved reference now includes the applied directives, so the reference saved by an earlier release no longer matches. The first run after upgrading regenerates the documentation, then saves a new reference.

## Update CI caches for the new `tmpDir` default

The schema reference used by `diffMethod` is saved in [`tmpDir`](/docs/reference/settings#tmpdir). The default moved from the shared OS temp folder (`/tmp/@graphql-markdown/docusaurus` on Linux) to a per-user cache folder, with one subfolder per output folder:

| OS      | Default location                                                                        |
| ------- | --------------------------------------------------------------------------------------- |
| Linux   | `$XDG_CACHE_HOME/graphql-markdown/diff/<id>` (or `~/.cache/graphql-markdown/diff/<id>`) |
| macOS   | `~/Library/Caches/graphql-markdown/diff/<id>`                                           |
| Windows | `%LOCALAPPDATA%\graphql-markdown\diff\<id>`                                             |

`<id>` is the first 16 characters of the SHA-256 hash of the resolved output folder, so it is stable from one run to the next. Because the location changed, a CI job that cached the old path finds no reference, and generation runs on every build. The simplest fix is to set `tmpDir` to a folder in the workspace and cache that folder:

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
+          path: .cache/graphql-markdown
           key: graphql-markdown-${{ hashFiles('schema.graphql') }}
```

The default folder is checked before use: it must be a real folder, owned by the current user, and not writable by others. If the check fails, a warning is logged and the schema is treated as changed. A folder you set with `tmpDir` is used as is, without this check.

## Fix invalid `groupByDirective` strings

The object form of [`groupByDirective`](/docs/reference/settings#groupbydirective) works as before, so a configuration that uses it needs no change:

```js title=".graphqlrc.js"
groupByDirective: { directive: "doc", field: "category", fallback: "Common" },
```

The string form, `@directive(field|=fallback)`, was only read from the command line. Configuration files and framework options ignored it. It is now accepted there too, as an alternative to the object form:

```js title=".graphqlrc.js"
groupByDirective: "@doc(category|=Common)",
```

Because the string is now read from configuration files, a string that does not match the format stops generation with an error. Earlier releases ignored it, so the documentation was generated without groups:

```text
Error: Invalid "doc(category)"
```

The directive needs its leading `@`. See [documentation categories](/docs/guides/group-by-directive) for the format.

## Links in descriptions

In schema descriptions, only `http` and `https` URLs and relative paths become links. A link with any other scheme, such as `mailto:`, `javascript:` or `data:`, is rendered as plain text. Update the description if you need a working link, for example by using an `https` URL.

```diff title="schema.graphql"
 """
-Contact [support](mailto:support@example.com).
+Contact [support](https://example.com/support).
 """
```

## Formatter presets rewrite pages in memory

The `mdx`, `mkdocs`, `mdbook` and `yard` presets of `@graphql-markdown/formatters` no longer export `afterRenderTypeEntitiesHook`. They export `transformRenderedPage` instead. The `docfx` preset still exports `afterRenderTypeEntitiesHook`, but it only maintains `toc.yml` and no longer rewrites pages.

A custom formatter that re-exports one of these hooks by name must export `transformRenderedPage` instead. A formatter that uses `export *` from the preset picks up the new export without any change.

```diff title="custom-formatter.js"
-export { afterRenderTypeEntitiesHook } from "@graphql-markdown/formatters/mkdocs";
+export { transformRenderedPage } from "@graphql-markdown/formatters/mkdocs";
```

`transformRenderedPage(content, context)` receives the page content and a context with `filePath`, `outputDir`, `baseURL`, and optionally `linkRoot` and `knownDocPaths`. It returns the final content of the page. It runs on each type and operation page after prettifying and before the page is written, so no hook has to read the page back from disk. See [page transform](/docs/reference/hooks#page-transform) for the full signature, and [extending a preset](/docs/reference/formatter#extending-a-preset) for how to override preset exports.

## Removed TypeScript exports

The regular expressions below were removed from `PATTERNS` in `@graphql-markdown/core/const/patterns`, which is exported on JSR only. If you import one of them, define the regular expression in your own code:

| Removed key               | Old regular expression    |
| ------------------------- | ------------------------- |
| `WORD_BOUNDARY`           | `/[^0-9A-Za-z]+/g`        |
| `CASE_TRANSITION`         | `/([a-z]+\|\d+)([A-Z])/g` |
| `LETTER_DIGIT_TRANSITION` | `/([a-z]+)(\d)/g`         |
| `DIGIT_LETTER_TRANSITION` | `/(\d+)([a-z])/g`         |
| `NUMERIC_PREFIX`          | `/^\d{2}-/`               |

```diff
- import { PATTERNS } from "@graphql-markdown/core/const/patterns";
+ const NUMERIC_PREFIX = /^\d{2}-/;
```
