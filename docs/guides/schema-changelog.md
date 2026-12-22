---
sidebar_position: 65
pagination_prev: null
pagination_next: null
description: Publish a "Schema changes" page next to your generated GraphQL documentation, built from git history or from snapshot files for remote schemas.
keywords:
  - GraphQL schema changelog
  - what changed in the API
  - schema history
  - gqlmd changelog update
---

import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";

# Publish a schema changelog

This guide publishes a **"Schema changes"** page next to your generated documentation: a "what changed in the API" history your readers can browse without reading `git log`. The changelog is opt-in — it is generated only when you set the [`changelog`](/docs/reference/settings#changelog) option — and it requires the optional `@graphql-markdown/changelog` package.

## Install the changelog package

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npm install @graphql-markdown/changelog
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm add @graphql-markdown/changelog
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn add @graphql-markdown/changelog
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bun add @graphql-markdown/changelog
```

</TabItem>
</Tabs>

:::caution
Setting `changelog` without the package installed logs a warning, and the documentation is generated without the changelog page.

:::

## Pick a history source

Set `changelog.source` to match how your schema is stored:

| Source                | `source`     | Use it when                                                                                                |
| --------------------- | ------------ | ---------------------------------------------------------------------------------------------------------- |
| Git history (default) | `"git"`      | Your schema is SDL files committed to the same git repository as the docs                                  |
| Snapshot files        | `"snapshot"` | Your schema is remote (URL, introspection) or built at generation time, so there is no git history to read |

## Git source (default)

**1. Commit your schema files.** The git source reads the history of the schema files themselves: they must be SDL files committed to the repository. A URL, introspection or code-first schema cannot be read from git — use the [snapshot source](#snapshot-source-remote-schemas) instead.

**2. Enable the changelog** in your configuration:

```js title="docusaurus.config.js"
plugins: [
    [
      "@graphql-markdown/docusaurus",
       /** @type {import('@graphql-markdown/types').ConfigOptions} */
       {
        schema: "./schema/swapi.graphql",
        rootPath: "./docs",
        baseURL: "swapi",
        // highlight-start
        changelog: {
          source: "git", // default, can be omitted
        },
        // highlight-end
        loaders: {
          GraphQLFileLoader: "@graphql-tools/graphql-file-loader" // local file schema
        },
      },
    ],
  ],
```

**3. Fetch the full history in CI.** The changelog is built from commits, so a shallow clone produces an incomplete page. Set `fetch-depth: 0` on the checkout step:

```yaml title=".github/workflows/docs.yml"
- uses: actions/checkout@v4
  with:
    fetch-depth: 0
```

A shallow clone is detected and logged once as a warning; the page is rendered from the history that is available.

Each run lists the commits touching your schema files (newest first, at most 100 entries), loads the schema at each revision and diffs consecutive revisions. Uncommitted working-tree changes appear as an **Unreleased** entry, computed on every run and never cached; the committed history is cached in [`tmpDir`](/docs/reference/settings#tmpdir), so an unchanged repository costs nothing. The result is deterministic: the same git history always produces the same page.

### Bound the history

Use `since` to start the history at a tag or a commit sha, and `labels` to choose how entries are titled:

```js
changelog: {
  source: "git",
  since: "v1.0.0", // oldest ref to include (a tag or commit sha; a date throws)
  labels: "tags", // default: the tag pointing at the commit, else the commit date
  // labels: "dates", // title every entry with its commit date instead
},
```

## Snapshot source (remote schemas)

For a schema without git history, the changelog reads **snapshot files** from a folder you commit to the repository. Entries are recorded by an explicit command, never by a docs build, so CI builds stay read-only and reproducible.

**1. Set the snapshot source:**

```js
changelog: {
  source: "snapshot",
  file: ".graphql-markdown/changelog", // default, can be omitted
},
```

The default folder is per project instance: the default instance uses `.graphql-markdown/changelog`, and an instance with another `id` (several graphql-config projects, or several Docusaurus plugin instances) uses `.graphql-markdown/changelog-<id>`, so instances never share a snapshot folder. An explicit `file` always wins.

**2. Record an entry locally** each time the schema changes:

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npx gqlmd changelog update
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm exec gqlmd changelog update
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn gqlmd changelog update
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bunx gqlmd changelog update
```

</TabItem>
</Tabs>

**3. Commit the snapshot folder** together with the schema change. Each `gqlmd changelog update` writes one JSON file (`<date>-<hash>.json`) holding the changes **and** the full SDL of that schema version. The newest entry is the baseline of the next update, so there is no shared "latest" file and branches do not conflict.

:::note
Run `gqlmd changelog update` on your machine or as a pull-request step, not in the docs build: a build only reads the committed snapshots. See the [command reference](/docs/reference/settings#gqlmd-changelog-update).

:::

## Choose what counts as a change

By default, revisions are compared with the plain `@graphql-markdown/diff` comparison, **independently of [`diffMethod`](/docs/reference/settings#diffmethod)**: the rules you pick to skip regeneration (for example ignoring description-only changes) are often not what a changelog should hide. Set `changelog.diff` to compare revisions with another diff module — it takes the same object form as `diffMethod`:

```js
changelog: {
  source: "git",
  // highlight-start
  diff: {
    module: "@graphql-markdown/diff-inspector",
    method: "SCHEMA-DIFF",
    options: { rules: ["ignoreDescriptionChanges"] },
  },
  // highlight-end
},
```

See [custom diff module](/docs/customize/custom-diff-module) to write your own.

## Show New and Updated badges

Set `changelog.badges` to `true` to mark the types and members changed in the **latest schema version** with a **new** or **updated** badge, lowercase like the `deprecated` badge on their documentation page:

```js
changelog: {
  source: "git",
  badges: true,
  diff: { module: "@graphql-markdown/diff-inspector", method: "SCHEMA-DIFF" },
},
```

- **new**: the type, or the field, input field or enum value, was added.
- **updated**: it was changed, or one of its members or arguments was added, changed or removed, or a directive was applied to or removed from it (except `@deprecated`). A new type shows no member badges.
- Description-only and deprecation-only changes show no badge, and a removed entity has no page to mark.
- The latest version is the newest changelog entry that has changes, including an "Unreleased" entry. When that entry was compared against an empty schema (the first schema revision ever), nothing is badged: everything would be new. A single entry after `changelog.since` is compared against the `since` ref, so it is badged.

:::warning Needs a diff module that reports change paths
Badges are built from the `changePath` and `category` of each change. Both the default `@graphql-markdown/diff` and `@graphql-markdown/diff-inspector` report them. A [custom diff module](/docs/customize/custom-diff-module#change-path-and-category) that does not gets **no badge**, and a warning is logged. Snapshot entries recorded before change paths existed are never rewritten: run `gqlmd changelog update` after the next schema change to record an entry that has them.
:::

Badges are stale by design: they describe the latest schema version, not the last time you generated. Pages skipped by [`diffMethod`](/docs/reference/settings#diffmethod) keep their old badges, so run with `--force` to refresh them after a new entry.

## What you get

- A **Schema changes** page at the root of the generated documentation, written after the homepage, through your configured [`outputAdapter`](/docs/reference/settings#outputadapter).
- With the [Nuxt theme](/docs/guides/nuxt), the page keeps its own route (`/api-reference/changelog`) and is linked as **Changelog** in the sidebar: it is not an entry of the single-page API reference.
- Entries newest first, each entry's changes grouped into **Breaking**, **Dangerous**, **Safe** and **Other**.
- The types and directives named in a change message link to their documentation page, built with the same link generation as the type pages themselves. Fields and arguments have no page of their own and stay plain text, and a type removed from the schema is not linked.
- All change messages and labels go through the same MDX escaping as schema descriptions, and long messages are truncated, so a verbose change cannot flood the page.
- The changelog is independent of [`diffMethod`](/docs/reference/settings#diffmethod): it is generated with `NONE`, `FORCE` and `--force` alike. A changelog failure is logged as a warning and never fails the documentation generation.

For the full option list, see the [`changelog` settings reference](/docs/reference/settings#changelog).
