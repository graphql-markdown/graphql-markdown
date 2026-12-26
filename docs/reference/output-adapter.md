---
sidebar_position: 36
description: Reference for the GraphQL-Markdown output adapter contract. The methods an adapter implements, when each one is called, how paths map to keys, and what happens when readFile or ensureDir is missing.
keywords:
  - GraphQL-Markdown output adapter
  - writeFile
  - readFile
  - ensureDir
  - output destination
---

# Output adapter

By default, GraphQL-Markdown writes every generated page to the local filesystem, under [`rootPath`](/docs/reference/settings#rootpath)/[`baseURL`](/docs/reference/settings#baseurl). The [`outputAdapter`](/docs/reference/settings#outputadapter) setting replaces that destination with one of your own.

This page covers what the renderer expects from an adapter. For worked examples, see [Output adapter recipes](/docs/customize/output-adapter). For the setting itself, see [`outputAdapter`](/docs/reference/settings#outputadapter).

## The contract

An adapter is an object with this shape:

```ts
interface OutputAdapter {
  writeFile: (filePath: string, content: string) => Promise<void>;
  readFile: (filePath: string) => Promise<string | undefined>;
  ensureDir?: (
    dirPath: string,
    options?: { forceEmpty?: boolean },
  ) => Promise<void>;
  removeFile?: (filePath: string) => Promise<void>;
}
```

`writeFile` and `readFile` are required. `ensureDir` is optional, so a destination with no directory concept can leave it out. Read [Deleted types](#deleted-types) before you do.

`removeFile` is optional. Watch mode calls it to delete the pages of removed types, and it must resolve when nothing exists at the path. Without it, stale pages are listed in a warning and kept.

## When each method is called

| Method       | Called                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ensureDir`  | once for the output directory when generation starts, then once per category directory by the Docusaurus and Hugo presets                         |
| `writeFile`  | once per type page, once for the homepage, plus any navigation file the preset maintains (`_category_.yml`, `_index.md`, `toc.yml`, `SUMMARY.md`) |
| `removeFile` | in watch mode, once per page of a type removed since the previous run                                                                             |
| `readFile`   | once per page for the DocFX, mdBook and MkDocs presets, once per category for Docusaurus, and once per navigation file a preset maintains         |

An adapter serves the whole run. There is no per-page opt-out.

## Paths are keys

An adapter receives the paths the filesystem writer would use. Two properties matter if you map them onto something other than a filesystem.

**They are relative to the working directory**, not absolute, unless [`rootPath`](/docs/reference/settings#rootpath) is itself absolute. With the default `rootPath: "./docs"` and `baseURL: "schema"`, a page arrives as `docs/schema/types/objects/book.md`. Key off them directly, or make them relative to `outputDir`. Do not assume a leading `/`.

A key derived from a relative path depends on the working directory the generator started from. Resolve both sides before comparing them. Mixing the two forms, such as a relative `rootPath` against an absolute path, yields a key that climbs out of the tree with `..`.

**One written path sits outside the output directory.** mdBook requires `SUMMARY.md` one level above the generated pages, so an adapter computing keys with `path.relative(outputDir, filePath)` gets a leading `..` for that one file, which many object stores reject.

Do not strip the `..`. That moves `SUMMARY.md` in among the pages, and its links, such as `schema/index.md`, then resolve one level too deep. Key off [`rootPath`](/docs/reference/settings#rootpath) instead. It keeps every path inside the tree and preserves the layout.

The Zola preset also reads, and never writes, one path outside the output directory: `<folder>.md` next to it (for example `docs/schema.md`).

This helper computes such a key:

```js
const toKey = (location) =>
  path
    .relative(path.resolve(rootPath), path.resolve(location))
    .split(path.sep)
    .join("/");
```

With the default settings, the keys are:

| Written                             | Key                            |
| ----------------------------------- | ------------------------------ |
| `docs/schema/types/objects/book.md` | `schema/types/objects/book.md` |
| `docs/schema/index.md`              | `schema/index.md`              |
| `docs/SUMMARY.md`                   | `SUMMARY.md`                   |

Use forward slashes in keys regardless of the OS that generated them, so the same schema produces the same keys everywhere.

## Reading back

Some presets post-process what they just wrote: DocFX rewrites `uid` values and builds `toc.yml`, mdBook and MkDocs rewrite internal links to relative paths, and Docusaurus checks whether a `_category_.yml` already exists before replacing it.

`readFile` serves that purpose. It returns `undefined` when there is nothing at the path. That is a normal answer, not a failure.

A destination that cannot serve back what it wrote may always return `undefined`. The consequences:

- DocFX, mdBook and MkDocs cannot rewrite internal links, which stay as absolute paths, and DocFX produces no `toc.yml`
- Docusaurus regenerates `_category_.yml` on every run, discarding edits made to it by hand

Starlight, Fumadocs, Vocs, Hugo and HonKit never read back their output, so a write-only destination costs them nothing.

GraphQL-Markdown reports the first page that cannot be read back once per adapter, not once per page. A broken destination stays visible without burying the run in identical errors.

## Deleted types

`ensureDir` receives `{ forceEmpty: true }` when [`force`](/docs/reference/settings#force) is set, which is how a run clears out what a previous one left behind. Without `ensureDir`, `force` has nothing to act on, and pages for types deleted from the schema stay in the destination forever.

A destination with no directories usually still wants `ensureDir` for that reason. Deleting by key prefix is the natural equivalent, as in the [Cloudflare R2 adapter](/docs/customize/output-adapter#a-cloudflare-r2-adapter). Leave it out only when the destination is disposable or pruned elsewhere.

## Formatting

Content arrives already formatted, so an adapter never handles [`pretty`](/docs/reference/settings#pretty). Prettifying happens before the adapter is called, so every destination receives identical bytes.
