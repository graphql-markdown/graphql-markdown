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

This guide publishes a **"Schema changes"** page next to your generated documentation: a "what changed in the API" history your readers can browse without reading `git log`. The changelog is opt-in — it is generated only when you set the [`changelog`](/docs/reference/settings#changelog) option — and it requires the optional `@graphql-markdown/changelog` package. The default git source also requires `@graphql-markdown/diff-git`.

## Install the changelog packages

For the git source, which is the default, install both packages:

<Tabs groupId="package-manager" queryString>
<TabItem value="npm" label="npm" default>

```shell
npm install @graphql-markdown/changelog @graphql-markdown/diff-git
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```shell
pnpm add @graphql-markdown/changelog @graphql-markdown/diff-git
```

</TabItem>
<TabItem value="yarn" label="yarn">

```shell
yarn add @graphql-markdown/changelog @graphql-markdown/diff-git
```

</TabItem>
<TabItem value="bun" label="bun">

```shell
bun add @graphql-markdown/changelog @graphql-markdown/diff-git
```

</TabItem>
</Tabs>

For the [snapshot source](#snapshot-source-remote-schemas), install only `@graphql-markdown/changelog`.

:::caution
If `@graphql-markdown/changelog` is missing, or `@graphql-markdown/diff-git` with the git source, the documentation is generated, a warning is logged and the changelog page is not written. A page from an earlier run stays, unless you use `--force`.

:::

## Pick a history source

Set `changelog.source` to match how your schema is stored:

| Source                | `source`     | Use it when                                                                                                |
| --------------------- | ------------ | ---------------------------------------------------------------------------------------------------------- |
| Git history (default) | `"git"`      | Your schema is SDL files committed to the same git repository as the docs                                  |
| Snapshot files        | `"snapshot"` | Your schema is remote (URL, introspection) or built at generation time, so there is no git history to read |

## Git source (default)

**1. Commit your schema files.** The git source reads the history of the schema files themselves: they must be SDL files committed to the repository. A URL, introspection or code-first schema cannot be read from git — use the [snapshot source](#snapshot-source-remote-schemas) instead.

The history covers the GraphQL files your [`schema`](/docs/reference/settings#schema) location selects: see [Which files are read](#which-files-are-read).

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

A shallow clone is detected and logged once as a warning. The page is then built from the commits of the clone only: older entries are missing and the oldest available commit appears as the first one. A `since` ref outside the clone stops the changelog, so the page is not written; a release tag outside the clone is ignored. Set `fetch-depth: 0` and build again.

### Which files are read

The git source reads the files your [`schema`](/docs/reference/settings#schema) location selects: a file, a folder, a glob such as `./schema/**/*.graphql`, or a list of them. As when the documentation is generated, wildcards skip hidden files and folders, and a `!` pattern (file, folder or glob) excludes what it matches.

- The current `schema` setting is applied to every past commit.
- Exclusions apply to the file paths of each revision: a type that was in an included file before it moved into an excluded one still shows in the history. To hide it, set `since` to a commit after the move.
- The case of a path must be exact. Parts holding wildcards ignore case on macOS and Windows but not on Linux, so match the case of your file names there too to get the same page everywhere.
- Symbolic links and submodules are not followed. If `schema` can select files through one, the changelog stops with a message: select the real files instead, or leave the linked folder or submodule out with `"!<path>/**"`, for example `"!./schema/shared/**"`. For a linked schema file, use `"!<path>"`. A linked folder stops the changelog even if it holds no schema files; links to other files, such as `.md`, do not. Its types are then left out of the documentation too. Old commits are skipped with a warning in the same case.
- An `#import` must be a relative path to a file that `schema` also selects. A commit with any other import (a missing or unselected file, an absolute path, a module name) is skipped with a warning.
- `#import` of a file excluded with `!` is not supported by the git source: the documentation is generated, but every such commit is skipped, `HEAD` included, and the page stays empty ("No schema changes recorded"). Remove the exclusion or use the [snapshot source](#snapshot-source-remote-schemas).
- A schema file renamed within what `schema` selects is followed: its history before the rename is kept. If you renamed the folder itself, the history starts at the rename, and its first entry lists the whole schema. To keep the older history, add the old path to `schema`, even if it no longer exists: `schema: ["./schema/**/*.graphql", "./old-schema/**/*.graphql"]`. Repeat your exclusions for the old path, for example `!./old-schema/internal.graphql`. Otherwise, the excluded types show in the older entries.

### Which commits get an entry

The changelog follows the main line of the branch you build from: the commits shown by `git log --first-parent`. How a branch was merged decides its entries:

- A merge commit is one entry with all the schema changes of the branch.
- A squash merge is one entry.
- A rebase or fast-forward merge is one entry per commit that changes the schema.

A commit that edits schema files without changing the schema (comments, formatting) has no entry. Exceptions: the oldest commit of the history, and a tagged commit, which is listed with "No changes" so that the release is visible. A tagged commit that does not touch the schema files has no entry.

Each run lists the main-line commits changing your schema files (newest first, at most 100 entries) and loads the schema at each of them: each entry is compared with the previous valid schema on the main line. Uncommitted working-tree changes appear as an **Unreleased** entry, computed on every run and never cached; the committed history is cached in [`tmpDir`](/docs/reference/settings#tmpdir), so an unchanged repository costs nothing. The result is deterministic: the same git history and configuration produce the same page on the same operating system.

### When an old commit has an invalid schema

A commit whose schema is invalid (its SDL cannot be parsed or built, an `#import` points to a file that is missing or that `schema` does not select, or `schema` can select files through a symbolic link or a submodule) is skipped with a warning such as `The changelog skips the revision 1a2b3c4, whose schema cannot be loaded: ...`. There is usually nothing to fix for an old commit: the next entry is compared with the last valid schema, so it also lists the changes of the skipped commit.

- To stop the warning, set `since` to a later valid commit. Earlier entries are then no longer listed.
- To find the cause, run `git show <commit>:<path to your schema>`.
- If the cause is an `#import` of a file that `schema` does not select, add that file to `schema`: this also repairs old commits. For other imports, see [Which files are read](#which-files-are-read).
- If `HEAD` is invalid, fix the schema. Until then, uncommitted changes are compared with the last valid schema.
- If a skipped commit has a release tag, no entry has that title. Its changes count for the next release, and the valid commits before it still belong to the tagged release.
- If the commit `since` points at is invalid, the first valid commit after it becomes the starting point and its changes are not listed.

Any other error, such as a git or system error, stops the changelog: the page is not written.

### Bound the history

Use `since` to start the history at a tag or a commit sha, and `labels` to choose how entries are titled:

```js
changelog: {
  source: "git",
  since: "v1.0.0", // only the main-line commits of v1.0.0..HEAD (a tag or commit sha; a date throws)
  labels: "tags", // default: the tag pointing at the commit, else the commit date
  // labels: "dates", // title every entry with its commit date instead
},
```

`since: "v1.0.0"` lists what changed after `v1.0.0`. The tagged commit has no entry; the first entry is compared with the schema at `v1.0.0`. If `since` is a commit of a branch that was merged, the history starts after the last main-line commit that `since` already contains, so the merge of that branch is listed, with changes that `since` already contains.

Only tags on the main line can title an entry. A tag that the branch you build from does not contain, such as one set on `main` when you build from `develop`, is ignored. Build from the branch that has the release tags to get release titles and badges.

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

The `gqlmd changelog update` command comes from `@graphql-markdown/cli`.

:::info
The command reads the `changelog` option from your GraphQL Config file, not from the Docusaurus plugin options. If you use Docusaurus, set `changelog` in the GraphQL Config file, so that the command and the site use the same folder. Remove it from the plugin options, so that it is set in one place only. That folder must then be inside the project. The GraphQL Config file must also provide `schema` and `loaders`. For a plugin instance with an `id`, declare a GraphQL Config project of that name and run `gqlmd changelog:<id> update`.

:::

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

**3. Commit the snapshot folder** together with the schema change. Each `gqlmd changelog update` writes one JSON file (`<date>-<hash>.json`) holding the changes **and** the full SDL of that schema version. Each entry names the entries it follows (`parents`), so there is no shared "latest" file and branches do not conflict.

With branches:

- Run the command on the branch before the pull request, or on `main` after the merge: both work.
- After a merge, the next update records only the changes that no entry has, such as a conflict resolved by hand, and the new entry follows both branches. With nothing to record, no file is written. Squash and rebase merges are fine.
- The same change recorded on both branches is listed in both entries.
- `parents` lists the entry or entries this one comes after. The command writes it: do not edit it.
- To undo the last entry, delete its file and run the command again.
- Entries of the same day are ordered by their time. With [`changelog.badges.latest: "entry"`](#show-new-and-updated-badges), badges cover the newest entry only, so after a merge they show the changes of one branch. `latest: "release"` does the same with snapshots.

Do not commit the command's [lock file](/docs/reference/settings#gqlmd-changelog-update): add `.update.lock*` to your `.gitignore`.

One entry file is at most 64 MiB, and a docs build keeps at most 256 MiB of entry files. See the [command reference](/docs/reference/settings#gqlmd-changelog-update) for what happens beyond these limits.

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

Set `changelog.badges` to mark the types and members changed in the **latest changes** with a **new** or **updated** badge, lowercase like the `deprecated` badge on their documentation page. The object form chooses what "latest" means. The entries the badges cover are called the **window** below.

```js
changelog: {
  source: "git",
  badges: { latest: "release" }, // or { latest: "entry" }, or true
  diff: { module: "@graphql-markdown/diff-inspector", method: "SCHEMA-DIFF" },
},
```

**Which should I use?**

- `true` or `{ latest: "entry" }`: the newest schema change.
- `{ latest: "release" }`: what shipped in the last git tag (git source only).
- `{ latest: "release", includeUnreleased: true }`: also what is in progress, the commits after the last tag and the "Unreleased" entry.

With `latest: "release"`, the window is the entries released in the latest tag: those after the previous tag, up to and including the latest tag. Entries after the latest tag are covered only with `includeUnreleased`. In tag mode the badges change only when you tag a release, not on every schema commit. Setting `labels: "dates"` does not change which tag defines the release.

Tag the merge commit or a later commit on the main line, not a commit of the feature branch. If the latest tag is on a feature-branch commit that was merged with a merge commit, the merge is not part of that release: only the main-line entries made after the previous tag and before the branch was created are, and they get the badges. With `includeUnreleased`, the merge is badged as unreleased work.

### Example

Two histories share these commits, newest first (a commit that does not touch the schema files has no entry). In the first history the docs-only tag `v1.2.0` does not exist, so the latest tag is `v1.1.0`; in the second it exists.

| Commit                                        | Entry label | Release  | Schema change                  |
| --------------------------------------------- | ----------- | -------- | ------------------------------ |
| D                                             | commit date | _none_   | adds `User.nickname`           |
| docs-only (tag `v1.2.0`, second history only) | _no entry_  | `v1.2.0` | none                           |
| C (tag `v1.1.0`)                              | `v1.1.0`    | `v1.1.0` | `User.email` becomes `String!` |
| B                                             | commit date | `v1.1.0` | adds type `Team`               |
| A                                             | commit date | `v1.1.0` | adds `User.email`              |
| first (tag `v1.0.0`)                          | `v1.0.0`    | `v1.0.0` | initial schema                 |

The release of an entry is the earliest tag that contains its commit.

| Case                                          | Config                                           | Badges                                                                                     |
| --------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Tagged, latest tag `v1.1.0`                   | `{ latest: "release" }`                          | Entries A, B and C: `Team` new, `User` updated, `User.email` new; `User.nickname` no badge |
| Same, with `includeUnreleased`                | `{ latest: "release", includeUnreleased: true }` | Entries A to D: as above, plus `User.nickname` new                                         |
| No tags reachable                             | `{ latest: "release" }`                          | A warning, then the newest entry (D) as with `latest: "entry"`                             |
| Latest tag without a schema change (`v1.2.0`) | `{ latest: "release" }`                          | No badge and no marker, and an info line; with `includeUnreleased`, entry D is badged      |

### How changes combine

The badges cover the whole window, not one entry:

- Added in the window: **new**, even if it was changed later in the window.
- Changed in the window (or one of its members was): **updated**.
- Removed at the end of the window: no badge, since it has no page to mark.
- Added, removed, then added again: **new**.
- The first-ever entry (compared against an empty schema) never badges: everything would be new. An entry right after `changelog.since` is compared against the `since` ref, so it is badged.
- A new type shows no member badges. Description-only and deprecation-only changes show no badge.

### The page marker

When badges are shown, the Schema changes page opens every entry covered by them with the plain text `*Latest changes*`, after the entry title, so readers see what the badges describe. The "Unreleased" entry is unmarked unless it is in the window. The first-ever entry and an empty window are never marked: "no badge" means no marker either.

### Fallbacks and messages

Each run logs which window is badged, for example (the text is an example) `Change badges: v1.1.0 (3 entries)`.

- No tags, or a snapshot source, with `latest: "release"`: a warning, and the badges follow the newest entry.
- The latest tag has no schema change: an info line, and no badge.
- `changelog.since` or the 100-entry cap can cut the start of the window. The cap is fixed, not a setting. When `since` is set, an info line says the window starts at `since`. The cap warning appears only when `since` is not set, the history reached 100 entries and the window includes the oldest loaded entry.

### After upgrading

After you upgrade `@graphql-markdown/diff-git`, `@graphql-markdown/diff` or `@graphql-markdown/diff-inspector`, the git history cache is rebuilt once, on the next run. There is nothing to do, with one exception on Deno and with JSR packages: if your diff package (`@graphql-markdown/diff` by default) is not a direct dependency installed in the project's `node_modules` folder, after upgrading another diff module or `@graphql-inspector/core`, delete the `git-history-cache/` folder in [`tmpDir`](/docs/reference/settings#tmpdir).

:::warning Needs a diff module that reports change paths
Badges are built from the `changePath` and `category` of each change. Both the default `@graphql-markdown/diff` and `@graphql-markdown/diff-inspector` report them. A [custom diff module](/docs/customize/custom-diff-module#change-path-and-category) that does not gets **no badge**, and a warning is logged. Snapshot entries recorded before change paths existed are never rewritten: run `gqlmd changelog update` after the next schema change to record an entry that has them.
:::

Badges describe the latest changes, not the last time you generated. Pages skipped by [`diffMethod`](/docs/reference/settings#diffmethod) keep their old badges, so run with `--force` to refresh them after a new entry.

## What you get

- A **Schema changes** page at the root of the generated documentation (`SCHEMA_CHANGELOG.md` or `.mdx`, so it does not clash with your own `CHANGELOG.md`), written after the homepage, through your configured [`outputAdapter`](/docs/reference/settings#outputadapter).
- With the [Nuxt theme](/docs/guides/nuxt), the page keeps its own route (`/api-reference/schema_changelog`) and is linked as **Changelog** in the sidebar: it is not an entry of the single-page API reference.
- Entries newest first (those covered by the [badges](#show-new-and-updated-badges) open with `*Latest changes*`), each entry's changes grouped into **Breaking**, **Dangerous**, **Safe** and **Other**.
- Names in a change message link to their documentation page, built with the same link generation as the type pages themselves:
  - **Linked**: types and directives, including built-in directives such as `@deprecated` when they have a page, and queries, mutations and subscriptions, [namespaced](/docs/guides/namespaced-operations) ones included (`Query.user` links to the page of the `user` query, `AdminQuery.users` to the page of `admin.users`).
  - **Linked through their parent**: other fields, arguments and enum values have no page of their own, so the type, directive or operation they belong to is linked (`Query.user(id:)` links to the page of the `user` query).
  - **Never linked**: built-in scalars, the root types (`Query`, `Mutation`, `Subscription`), types that only group [namespaced operations](/docs/guides/namespaced-operations), operations whose namespace type can be reached by several paths from the root types, because the right page cannot be determined, and entities removed from the schema.

  With the built-in diff modules, text quoted from the schema (descriptions, default values, deprecation reasons) is never linked either. With a [custom diff module](/docs/customize/custom-diff-module), a type name in such text may be linked.

- All change messages and labels go through the same MDX escaping as schema descriptions, and long messages are truncated, so a verbose change cannot flood the page.
- The changelog is independent of [`diffMethod`](/docs/reference/settings#diffmethod): it is generated with `NONE`, `FORCE` and `--force` alike. A changelog failure is logged as a warning and never fails the documentation generation.
- When `diffMethod` skips an unchanged schema, the changelog page is still updated. With DocFX, mdBook, Docsify or YARD, the documentation is generated once if the page does not exist, so the navigation lists it. If the page exists but is missing from the navigation, for example after a hook veto, run once with [`--force`](/docs/reference/settings#force).

For the full option list, see the [`changelog` settings reference](/docs/reference/settings#changelog).
