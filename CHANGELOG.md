<a id="1.46.0"></a>
# [1.46.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.46.0) - 2026-12-10

1.46.0 adds a watch mode for local development, lets new sites import their settings from SpectaQL or Magidoc, adds `gqlmd config show` to print the resolved configuration, and makes generation much faster on large schemas.

> [!WARNING]
> **A big release, just before the holidays.** 1.46.0 bundles a lot of changes across all packages, including watch mode, stricter configuration checks and security fixes. Before you upgrade a production site, try it on a branch: run once with `--force` and review the generated pages.

**Check before upgrading** if you use `diffMethod`, use a custom `formatter` module, set `groupByDirective`, `hierarchy` or `deprecated` as a string in a configuration file, link to `mailto:` or other non-web URLs in schema descriptions, or import `PATTERNS` from core. [Upgrade to 1.46](https://graphql-markdown.dev/docs/guides/upgrade-1-46) explains what to do for each.

### ✨ New

- **Watch mode (development only).** `--watch` regenerates the pages when you edit the schema. Local files are watched; remote schemas are checked every 60 seconds (change it with `--watch-interval`, minimum 20). Pages of removed types are deleted, and a failed run keeps the last good pages. `--watch` can't be combined with `--config` ([#3836](https://github.com/graphql-markdown/graphql-markdown/pull/3836)). See the [Watch mode guide](https://graphql-markdown.dev/docs/guides/watch-mode).

  ```shell
  npx gqlmd graphql-to-doc --watch
  npx docusaurus graphql-to-doc --watch
  ```

  - **Docusaurus:** watch mode also restarts when `docusaurus.config` changes ([#3838](https://github.com/graphql-markdown/graphql-markdown/pull/3838)).
  - **Nuxt:** `nuxt dev` now regenerates the pages by itself when the schema changes. Set `gqlmdGenerate: { watch: false }` to turn it off ([#3840](https://github.com/graphql-markdown/graphql-markdown/pull/3840)). New Nuxt projects no longer need a schema `watch` entry in `nuxt.config.ts` ([#3842](https://github.com/graphql-markdown/graphql-markdown/pull/3842)).

- **Migrate from SpectaQL or Magidoc.** `create-graphql-markdown-docs --from <tool>` reads the other tool's configuration and copies the schema source, title and request headers into a new site or an existing project. Header values are not copied: they become environment variable references ([#3788](https://github.com/graphql-markdown/graphql-markdown/pull/3788)). See [Migrate from another tool](https://graphql-markdown.dev/docs/guides/migrate).

  ```shell
  npm create graphql-markdown-docs@latest -- --from spectaql --output docs/api
  ```

- **Print the resolved configuration.** `gqlmd config show` prints the configuration a run would use, after merging CLI flags, plugin options and GraphQL Config. Use `--format json`, `yaml` or `mjs` for scripts, and `--id <project>` for a multi-project config. Under Docusaurus, use `--print-config` ([#3895](https://github.com/graphql-markdown/graphql-markdown/pull/3895)). See the [settings reference](https://graphql-markdown.dev/docs/reference/settings#--print-config).

  ```shell
  npx gqlmd config show --format json
  npx docusaurus graphql-to-doc --print-config --format json
  ```

- **`gqlmd telemetry enable`, `disable` and `status` are subcommands**, so `gqlmd telemetry --help` lists them and a typo gets a suggestion ([#3903](https://github.com/graphql-markdown/graphql-markdown/pull/3903)). `graphql-to-doc --help` and `config show --help` end with examples ([#3905](https://github.com/graphql-markdown/graphql-markdown/pull/3905)).

### ⚠️ Breaking changes

- **`diffMethod` now skips generation when the schema hasn't changed.** With `SCHEMA-DIFF` or `SCHEMA-HASH`, an unchanged schema no longer regenerates pages that already exist. Earlier releases always regenerated. After changing a setting such as `formatter` or `groupByDirective`, run once with `--force` ([#3829](https://github.com/graphql-markdown/graphql-markdown/pull/3829)). The log says when a run is skipped:

  ```text
  No changes detected in schema "./schema.graphql": documentation not regenerated. Use --force to regenerate.
  ```

  The saved reference now includes applied directives. Run once with `--force` after upgrading so your pages pick up this release's changes.

- **Generation fails when the `formatter` module cannot be loaded.** Earlier releases logged a warning and used the default formatter, so a typo in `formatter` silently produced default pages ([#3885](https://github.com/graphql-markdown/graphql-markdown/pull/3885)). Fix the module path or package name in your configuration.

- **Five unused regexes removed from `PATTERNS`** (`jsr:@graphql-markdown/core/const/patterns`, JSR only): `WORD_BOUNDARY`, `CASE_TRANSITION`, `LETTER_DIGIT_TRANSITION`, `DIGIT_LETTER_TRANSITION` and `NUMERIC_PREFIX`. The upgrade guide lists their old values so you can copy them ([#3851](https://github.com/graphql-markdown/graphql-markdown/pull/3851)).

### 🔀 Behaviour changes

- **A typo in `hierarchy` or `deprecated` now stops generation.** Earlier releases silently used the default. Values are still case-insensitive, and an empty value still means the default ([#3900](https://github.com/graphql-markdown/graphql-markdown/pull/3900)):

  ```text
  Error: Invalid "hierarchy" value "entty": expected api, entity or flat.
  ```

- **`-h` shows help** on `graphql-to-doc` and `gqlmd config show`, like every other command. `-h <file>` still sets the homepage for now, with a deprecation warning (see below) ([#3898](https://github.com/graphql-markdown/graphql-markdown/pull/3898)).
- **An unknown `gqlmd telemetry` action** now fails with `error: unknown command '<action>'` and a suggestion, instead of `Unknown action "<action>"` ([#3903](https://github.com/graphql-markdown/graphql-markdown/pull/3903)).

- **`groupByDirective` written as a string in a configuration file now works.** Earlier releases ignored it, so pages were not grouped. Now pages move into one folder per category and their URLs change: run once with `--force` to remove the old pages. An invalid string stops generation with `Invalid "…"`. The object form is unchanged ([#3818](https://github.com/graphql-markdown/graphql-markdown/pull/3818)).
- **The `diffMethod` reference moved** from the shared temp folder to a private folder in your user cache (for example `~/.cache/graphql-markdown/diff/` on Linux). To skip unchanged schemas in CI, cache that folder (or set `tmpDir`) together with the generated pages ([#3812](https://github.com/graphql-markdown/graphql-markdown/pull/3812)).
- **All schema files listed in `.graphqlrc` are loaded**, not just the first, so you may get more pages. If an entry has loader options, only the first entry is used, and a warning now says so ([#3789](https://github.com/graphql-markdown/graphql-markdown/pull/3789), [#3828](https://github.com/graphql-markdown/graphql-markdown/pull/3828)).

### 🗑️ Deprecated

These still work and log a warning once; they will be removed in a future minor release.

- **`--config`** → `gqlmd config show`, or `--print-config` under Docusaurus ([#3895](https://github.com/graphql-markdown/graphql-markdown/pull/3895)).

  ```diff
  - npx gqlmd graphql-to-doc --config
  + npx gqlmd config show
  ```

- **`-h <file>`** → `--homepage <file>` ([#3898](https://github.com/graphql-markdown/graphql-markdown/pull/3898)).

  ```diff
  - npx gqlmd graphql-to-doc -h ./docs/home.md
  + npx gqlmd graphql-to-doc --homepage ./docs/home.md
  ```

- **`afterRenderTypeEntitiesHook` exported by the `mdx`, `mkdocs`, `mdbook` and `yard` presets** → `transformRenderedPage`. Custom formatters that re-export the hook keep working; the `docfx` hook no longer rewrites pages ([#3811](https://github.com/graphql-markdown/graphql-markdown/pull/3811), [#3893](https://github.com/graphql-markdown/graphql-markdown/pull/3893)).

  ```diff
  - export { afterRenderTypeEntitiesHook } from "@graphql-markdown/formatters/mkdocs";
  + export { transformRenderedPage } from "@graphql-markdown/formatters/mkdocs";
  ```

### 🔒 Security

- **Unsafe links in schema descriptions become plain text.** Only `http`/`https` URLs and links without a scheme (paths, `#anchors`) stay links. `javascript:`, `data:`, `mailto:` and other schemes are shown as text. Character references and backslash escapes are decoded before the check, and paths with a query string such as `/search?q=1&page=2` stay links ([#3810](https://github.com/graphql-markdown/graphql-markdown/pull/3810), [#3871](https://github.com/graphql-markdown/graphql-markdown/pull/3871)).
- **Nuxt Content / Docus: schema text can no longer inject MDC components** (`::name` blocks, inline `:name`). Such colons are written as `&#x003A;`, which renders as `:`. Emoji shortcodes such as `:smile:` in descriptions now render literally.
- **Code fences in schema text stay code only when every supported renderer agrees**, including Python-Markdown (MkDocs, Pelican). A fence opened with 3 backticks and closed with 4 is now escaped like regular text, so it can't leak raw HTML.
- **Watch mode masks credentials, query strings and fragments of remote schema URLs** in every log message, including loader errors ([#3881](https://github.com/graphql-markdown/graphql-markdown/pull/3881)).
- **`--from` no longer copies credentials or query parameters of the imported schema URL** into `.graphqlrc` or the terminal; they become environment variable references ([#3886](https://github.com/graphql-markdown/graphql-markdown/pull/3886)).
- **The `diffMethod` reference folder is private.** The default folder must belong to you and not be writable by others, and the reference is written atomically ([#3812](https://github.com/graphql-markdown/graphql-markdown/pull/3812)).
- **Templates only read a value's own properties.** In `interpolate` and `directiveDescriptor`, `${constructor}` now prints the fallback instead of a built-in function ([#3807](https://github.com/graphql-markdown/graphql-markdown/pull/3807)).

### ⚡ Performance

- **Large schemas generate much faster.** "Returned By", "Member Of" and "Implemented By" are now computed once per schema. A 1,500-type schema used to take more than 5 minutes for this step; it now takes about 10 ms ([#3805](https://github.com/graphql-markdown/graphql-markdown/pull/3805)).
- **Fewer file writes.** The `mdx`, `mkdocs`, `mdbook`, `yard` and `docfx` presets write each page once instead of twice ([#3811](https://github.com/graphql-markdown/graphql-markdown/pull/3811)). Category files such as `_category_.yml` are written once per folder instead of once per type ([#3800](https://github.com/graphql-markdown/graphql-markdown/pull/3800)). At most 32 pages are written at a time; set `GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES` to change it ([#3808](https://github.com/graphql-markdown/graphql-markdown/pull/3808)).
- **Prettier is set up once per run** instead of once per page when `pretty` is on ([#3801](https://github.com/graphql-markdown/graphql-markdown/pull/3801)).

### 🐛 Fixes

- `diffMethod` now updates its saved reference after each successful run. Before, once the schema had changed, every later run regenerated ([#3802](https://github.com/graphql-markdown/graphql-markdown/pull/3802)).
- `beforeRenderTypeEntitiesHook` is now called. It was documented but never ran. It runs before each page, and `event.preventDefault()` skips the page ([#3795](https://github.com/graphql-markdown/graphql-markdown/pull/3795)).
- Very large code blocks no longer crash with a stack overflow ([#3805](https://github.com/graphql-markdown/graphql-markdown/pull/3805)).
- `loadSchema` no longer changes the options object you pass to it ([#3806](https://github.com/graphql-markdown/graphql-markdown/pull/3806)).
- Nuxt: changes to `generate-docs.ts` now apply while `nuxt dev` is running ([#3825](https://github.com/graphql-markdown/graphql-markdown/pull/3825)).
- `--watch` restarts on the next file change when the first run fails, instead of hanging ([#3880](https://github.com/graphql-markdown/graphql-markdown/pull/3880)). Polling backs off exponentially, up to 5 minutes; `Retry-After` is not used ([#3879](https://github.com/graphql-markdown/graphql-markdown/pull/3879)).
- `gqlmd --help` and `gqlmd --version` work in a folder without a GraphQL Config file ([#3883](https://github.com/graphql-markdown/graphql-markdown/pull/3883)).
- `gqlmd config show --id <project>` reports the real error when the GraphQL Config file is broken, instead of `Unknown project` ([#3904](https://github.com/graphql-markdown/graphql-markdown/pull/3904)).
- Under Docusaurus, an error such as `--watch-clean` without `--watch` prints one line and exits with code 1, instead of a stack trace ([#3902](https://github.com/graphql-markdown/graphql-markdown/pull/3902)). An unknown option reports `unknown option` instead of crashing with a `TypeError` ([#3895](https://github.com/graphql-markdown/graphql-markdown/pull/3895)).
- `create-graphql-markdown-docs`: `--install` with `--no-install` is rejected, and unexpected arguments are reported before the welcome banner ([#3901](https://github.com/graphql-markdown/graphql-markdown/pull/3901)).
- Formatters built with a preset's `createMDXFormatter()` keep the preset's page rewriting ([#3870](https://github.com/graphql-markdown/graphql-markdown/pull/3870)).
- A directive description template that refers to an object argument prints it as JSON instead of crashing ([#3878](https://github.com/graphql-markdown/graphql-markdown/pull/3878)).
- The `@graphql-markdown/helpers/directives/*` subpath exports point to files that exist ([#3876](https://github.com/graphql-markdown/graphql-markdown/pull/3876)).
- The schema reference folder warning is logged once per run instead of twice ([#3882](https://github.com/graphql-markdown/graphql-markdown/pull/3882)).
- Packaging: the `prettier` optional peer accepts any Prettier 3 (`^3.0.0`) ([#3877](https://github.com/graphql-markdown/graphql-markdown/pull/3877)); `formatters` declares `core` 1.29 or later as an optional peer ([#3869](https://github.com/graphql-markdown/graphql-markdown/pull/3869)); `nuxt-theme`, `formatters` and `create-graphql-markdown-docs` include the LICENSE file ([#3875](https://github.com/graphql-markdown/graphql-markdown/pull/3875)).

### 🧩 For plugin and formatter authors

- Custom formatters can export `transformRenderedPage(content, context)` to change a page before it is saved ([#3811](https://github.com/graphql-markdown/graphql-markdown/pull/3811)).
- Custom output adapters can implement `removeFile(filePath)`, so watch mode can delete pages of removed types ([#3831](https://github.com/graphql-markdown/graphql-markdown/pull/3831)).
- `@graphql-markdown/diff`: `checkSchemaChanges` no longer saves a missing reference; call `updateSchemaReference` after a successful run ([#3829](https://github.com/graphql-markdown/graphql-markdown/pull/3829)).

### 📊 Telemetry

- Telemetry now also reports the `--watch`, `--watch-interval` and `--watch-clean` flags, and for projects created with `--from`, the tool you migrated from ([#3836](https://github.com/graphql-markdown/graphql-markdown/pull/3836), [#3799](https://github.com/graphql-markdown/graphql-markdown/pull/3799)). Printing the configuration (`config show`, `--print-config`) sends no telemetry ([#3895](https://github.com/graphql-markdown/graphql-markdown/pull/3895)). Set `GRAPHQL_MARKDOWN_TELEMETRY_DISABLED=1` or run `gqlmd telemetry disable` to turn telemetry off.

### 📦 Packages

`@graphql-markdown/cli` 1.4.0 · `core` 1.29.0 · `diff` 1.2.0 · `docusaurus` 1.40.0 · `formatters` 1.5.0 · `graphql` 1.4.3 · `helpers` 1.2.10 · `logger` 1.1.9 · `nuxt-theme` 0.4.0 · `printer-legacy` 1.21.4 · `telemetry` 0.3.0 · `types` 1.20.0 · `utils` 1.15.0 · `create-graphql-markdown-docs` 1.4.0




[Changes][1.46.0]


<a id="1.45.1"></a>
# [1.45.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.45.1) - 2026-12-03

1.45.1 makes the published packages smaller. There are no breaking changes and no change in behaviour.

### 📦 Build

- **No declaration maps in the npm packages.** The packages no longer ship the `.d.ts.map` files. They pointed to TypeScript sources that are not published, so editors could not follow them and fell back to the `.d.ts` files anyway. Dropping them makes each package about 10% smaller. JSR packages are unchanged ([#3782](https://github.com/graphql-markdown/graphql-markdown/pull/3782)).

### 📦 Packages

`@graphql-markdown/cli` 1.3.3 · `core` 1.28.3 · `diff` 1.1.28 · `docusaurus` 1.39.7 · `formatters` 1.4.1 · `graphql` 1.4.2 · `helpers` 1.2.9 · `logger` 1.1.8 · `nuxt-theme` 0.3.3 · `printer-legacy` 1.21.3 · `telemetry` 0.2.4 · `types` 1.19.1 · `utils` 1.14.6 · `create-graphql-markdown-docs` 1.3.1



[Changes][1.45.1]


<a id="1.45.0"></a>
# [1.45.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.45.0) - 2026-12-03

1.45.0 adds a formatter preset for [YARD](https://yardoc.org/), the Ruby documentation tool, and fixes four bugs. There are no breaking changes.

### ✨ New

- **YARD preset.** `@graphql-markdown/formatters/yard` generates pages that YARD renders as extra files with its default kramdown provider. The preset uses the flat hierarchy, because YARD names pages after their file name only. `npm create graphql-markdown-docs` can wire an existing YARD project ([#3766](https://github.com/graphql-markdown/graphql-markdown/pull/3766)). See the [YARD guide](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/formatters/src/yard/README.md).

  ```yaml
  # .graphqlrc.yml
  schema: ./schema.graphql
  extensions:
    graphql-markdown:
      rootPath: ./docs
      baseURL: graphql
      homepage: false
      formatter: "@graphql-markdown/formatters/yard"
  ```

  ```
  # .yardopts
  --markup markdown
  --markup-provider kramdown
  -
  docs/graphql/index.md
  docs/graphql/*.md
  ```

### 🐛 Fixes

- **Relation lists sort by name.** "Used by" and the other relation lists sort entries by name and only use the page link to break ties, so their order no longer changes with the page URLs, for example with the flat hierarchy ([#3767](https://github.com/graphql-markdown/graphql-markdown/pull/3767)).
- **Each run uses its own options.** A second generation run in the same Node.js process, such as a script that renders two GraphQL Config projects one after the other, no longer reuses the first run's formatter and settings ([#3733](https://github.com/graphql-markdown/graphql-markdown/pull/3733)).
- **HonKit callouts keep multi-line text inside.** Every line of the callout text is quoted, so a multi-line deprecation reason no longer renders below the callout ([#3734](https://github.com/graphql-markdown/graphql-markdown/pull/3734)).
- **Nuxt theme: list types keep their brackets.** Nuxt Content read `[Project!]` as an inline span, so a field typed `[Project!]!` was shown as `Project!!` in headings; it now reads `[Project!]!` ([#3728](https://github.com/graphql-markdown/graphql-markdown/pull/3728)).


### 📦 Packages

`@graphql-markdown/cli` 1.3.2 · `core` 1.28.2 · `docusaurus` 1.39.6 · `formatters` 1.4.0 · `nuxt-theme` 0.3.2 · `printer-legacy` 1.21.2 · `telemetry` 0.2.3 · `create-graphql-markdown-docs` 1.3.0



[Changes][1.45.0]


<a id="1.44.1"></a>
# [1.44.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.44.1) - 2026-11-24

1.44.1 is a bug-fix release. GraphQL Config settings are no longer overridden by the Docusaurus plugin's or the Nuxt theme's defaults. Relative module paths now resolve from your project instead of the installed package, and an option set to `undefined` no longer overrides a default. There are no breaking changes.

### 🐛 Fixes

- **GraphQL Config settings are respected by the Docusaurus plugin and the Nuxt theme.** A `formatter` set in GraphQL Config was replaced by the Docusaurus plugin's default formatter ([#3708](https://github.com/graphql-markdown/graphql-markdown/pull/3708)). The Nuxt theme did the same with `formatter`, `rootPath`, `baseURL`, `loaders` and `printTypeOptions` ([#3709](https://github.com/graphql-markdown/graphql-markdown/pull/3709)). Their defaults now apply only when neither GraphQL Config nor the plugin or module options set the value.

  ```yaml
  # .graphqlrc.yml — now honoured by the Docusaurus plugin and the Nuxt theme
  schema: ./schema.graphql
  extensions:
    graphql-markdown:
      formatter: "@graphql-markdown/formatters/mdx"
      rootPath: ./content
  ```

- **Relative module paths resolve from the working directory**, like `rootPath` and `homepage`. This applies to `formatter`, `loaders`, a custom diff module ([#3717](https://github.com/graphql-markdown/graphql-markdown/pull/3717)) and the logger module ([#3720](https://github.com/graphql-markdown/graphql-markdown/pull/3720)). They used to be resolved from the installed package folder, so the module failed to load: the default formatter was used, the loader or logger import failed, or the diff check was skipped.

  ```js
  formatter: "./lib/custom-mdx.cjs", // resolved from process.cwd()
  ```

- **An option set to `undefined` is ignored**, for example one read from an unset environment variable. It used to override the default or the GraphQL Config value with `undefined`. `outputAdapter: null` still disables an adapter set in GraphQL Config ([#3722](https://github.com/graphql-markdown/graphql-markdown/pull/3722)).

  ```ts
  const config = await buildConfig({
    schema: "./schema.graphql",
    // When DOCS_ROOT is not set, rootPath comes from GraphQL Config or the default
    rootPath: process.env.DOCS_ROOT,
  });
  ```

- **Cleaner generated Markdown.** Blocks are separated by exactly one blank line, and headings and quote lines no longer have trailing spaces. Rendered pages look the same, but the source is tidier and diffs between regenerations are smaller ([#3711](https://github.com/graphql-markdown/graphql-markdown/pull/3711)).

### 📝 Documentation

- New guide, [Markdown copies](https://graphql-markdown.dev/docs/guides/markdown-copies): publish a plain Markdown copy of every generated page at `<page-url>.md`, for readers and LLM agents ([#3712](https://github.com/graphql-markdown/graphql-markdown/pull/3712), [#3713](https://github.com/graphql-markdown/graphql-markdown/pull/3713), [#3714](https://github.com/graphql-markdown/graphql-markdown/pull/3714)).


### 📦 Packages

`@graphql-markdown/cli` 1.3.1 · `core` 1.28.1 · `diff` 1.1.27 · `docusaurus` 1.39.5 · `formatters` 1.3.1 · `graphql` 1.4.1 · `helpers` 1.2.8 · `logger` 1.1.7 · `nuxt-theme` 0.3.1 · `printer-legacy` 1.21.1 · `utils` 1.14.5 · `create-graphql-markdown-docs` 1.2.1



[Changes][1.44.1]


<a id="1.44.0"></a>
# [1.44.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.44.0) - 2026-11-22

1.44.0 removes two deprecated settings, `mdxParser` (deprecated in [1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0)) and `customDirective` (deprecated in [1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0)), and stops ignoring settings it doesn't support, so a misspelled option now fails loudly instead of silently doing nothing. It also adds Zola and Docsify formatter presets, and it fixes how deprecation notices render in CommonMark output and in the Nuxt theme.

### ⚠️ Breaking changes

**Check your configuration before upgrading.** A configuration that ran on 1.43 can fail on 1.44. [Upgrade to 1.44](https://graphql-markdown.dev/docs/guides/upgrade-1-44) walks through each change.

- **`mdxParser` is removed** (deprecated since [1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0)). Use `formatter`, which takes the same value. Replace the `--mdxParser` CLI flag with `--formatter` ([#3649](https://github.com/graphql-markdown/graphql-markdown/pull/3649)).

  ```diff
  - mdxParser: "@graphql-markdown/formatters/hugo",
  + formatter: "@graphql-markdown/formatters/hugo",
  ```

- **`customDirective` is removed** (deprecated since [1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0)). Use [`decorators`](https://graphql-markdown.dev/docs/customize/decorators): each `customDirective` entry becomes one decorator for its description and one for its tag. See [migrating from `customDirective`](https://graphql-markdown.dev/docs/customize/decorators#migrating-from-customdirective) ([#3649](https://github.com/graphql-markdown/graphql-markdown/pull/3649)).

  ```diff
  - customDirective: {
  -   auth: { descriptor: (directive, node) => directiveDescriptor(directive, node, "Requires the `${requires}` role.") },
  - },
  + decorators: {
  +   authDescription: {
  +     predicate: hasDirectiveNamed("auth"),
  +     position: { into: "description" },
  +     render: withDirective("auth", (directive, options, { type }) =>
  +       escapeMDX(directiveDescriptor(directive, type, "Requires the `${requires}` role.")),
  +     ),
  +   },
  + },
  ```

  The related TypeScript exports are removed too: the `CustomDirective*` types from `@graphql-markdown/types`, the custom directive helpers (`isCustomDirective`, `getCustomDirectives`, `WILDCARD_DIRECTIVE`, …) from `@graphql-markdown/graphql`, and `buildCustomDirectiveDecorators` from `@graphql-markdown/printer-legacy`. The upgrade guide lists each one with its replacement.

- **Unsupported settings are rejected.** Earlier releases silently ignored a setting they did not know. Generation now stops with an error that names every unsupported setting at once and suggests the closest supported one for a likely typo ([#3683](https://github.com/graphql-markdown/graphql-markdown/pull/3683), [#3695](https://github.com/graphql-markdown/graphql-markdown/pull/3695)):

  ```text
  Error: Unsupported settings "mdxParser", "fromatter" (did you mean "formatter"?). See https://graphql-markdown.dev/docs/reference/settings for the list of supported settings.
  ```

### New features ✨

- **Zola and Docsify presets** in `@graphql-markdown/formatters`, and `npm create graphql-markdown-docs` can wire both frameworks ([#3667](https://github.com/graphql-markdown/graphql-markdown/pull/3667), [#3668](https://github.com/graphql-markdown/graphql-markdown/pull/3668)). See the [supported formatters](https://graphql-markdown.dev/docs/guides/other-frameworks#supported-formatters):

  ```js
  formatter: "@graphql-markdown/formatters/zola", // or "@graphql-markdown/formatters/docsify"
  ```

- **Link entities in deprecation reasons.** `@graphql-markdown/printer-legacy` exports `toLink`, so a custom formatter can turn a type name in a deprecation reason into the same link the printer builds. See the [recipe](https://graphql-markdown.dev/docs/customize/hooks#link-entities-in-deprecation-reasons) ([#3663](https://github.com/graphql-markdown/graphql-markdown/pull/3663)).
- **Wrap the Nuxt theme formatter.** It is exported as `@graphql-markdown/nuxt-theme/formatter`, so a custom formatter can extend it instead of starting over ([#3676](https://github.com/graphql-markdown/graphql-markdown/pull/3676)):

  ```js
  import * as preset from "@graphql-markdown/nuxt-theme/formatter";
  ```

- **`getSchemaEntity` resolves wrapped types.** It no longer needs print options, and `isEntity` predicates and the decorator context `entity` now resolve `List`/`NonNull` types instead of returning `undefined` ([#3663](https://github.com/graphql-markdown/graphql-markdown/pull/3663)).

### Bug fixes 🐛

- **Formatter presets:** functions exported next to a spread preset (`{ ...preset, formatMDXBadge }`) now override the preset's own, and spread Docusaurus presets keep version-aware permalinks ([#3664](https://github.com/graphql-markdown/graphql-markdown/pull/3664)).
- **CommonMark output:** the default admonition renders its text as Markdown, so inline code and links in deprecation reasons are no longer printed literally ([#3680](https://github.com/graphql-markdown/graphql-markdown/pull/3680)).
- **Nested namespaces:** category index files of nested operation namespaces are written parent folder first, so output adapters and event handlers receive them in order ([#3684](https://github.com/graphql-markdown/graphql-markdown/pull/3684)).
- **Nuxt theme** 0.3.0:
  - Deprecation notices keep their links and inline code, and type-level notices no longer repeat the badge text ([#3678](https://github.com/graphql-markdown/graphql-markdown/pull/3678)).
  - `createGenerateDocs` forwards every option it doesn't set itself, such as `telemetry: false`, `pretty` or `force`, instead of dropping them ([#3675](https://github.com/graphql-markdown/graphql-markdown/pull/3675)).
  - Search snippets no longer show HTML entities for quotes and similar characters, deprecated sidebar entries have an accessible name, and reference page titles include the site title ([#3625](https://github.com/graphql-markdown/graphql-markdown/pull/3625)).
- **Messages:** the formatter load error names the `formatter` setting ([#3685](https://github.com/graphql-markdown/graphql-markdown/pull/3685))

### Upgrading

- Update your `@graphql-markdown/*` packages, then run generation once. If it reports unsupported settings, follow [Upgrade to 1.44](https://graphql-markdown.dev/docs/guides/upgrade-1-44).
- Nuxt sites: update `@graphql-markdown/nuxt-theme` to `^0.3.0`. A `^0.2.x` range does not pick up 0.3.0.



[Changes][1.44.0]


<a id="1.43.1"></a>
# [1.43.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.43.1) - 2026-11-19

1.43.1 is a patch release for the Nuxt theme. It fixes search on the single-page API reference and the rendering of type badges and deprecation callouts in production builds.

### Bug fixes 🐛

- **`@graphql-markdown/nuxt-theme`** 0.2.4:
  - Search found nothing on the single-page reference. Results are now matched to the sidebar's in-page anchors, so every group shows up. The search index no longer contains `{#id}` heading markers or Shiki CSS ([#3620](https://github.com/graphql-markdown/graphql-markdown/pull/3620)).
  - Type badges (`enum`, `scalar`, `non-null`, `deprecated`) and deprecation callouts rendered as raw `<UBadge>`/`<UAlert>` tags in production builds (`nuxi generate`). They now render as Nuxt UI components ([#3621](https://github.com/graphql-markdown/graphql-markdown/pull/3621), [#3622](https://github.com/graphql-markdown/graphql-markdown/pull/3622)).
  - The kind badge no longer covers the first line of a snippet in code tabs ([#3620](https://github.com/graphql-markdown/graphql-markdown/pull/3620)).
  - Directives have their own "Directives" sidebar section instead of being listed under "Types" ([#3620](https://github.com/graphql-markdown/graphql-markdown/pull/3620)).
- **`create-graphql-markdown-docs`** 1.1.4: the Nuxt template now requires `@graphql-markdown/nuxt-theme` `^0.2.4`.

To upgrade an existing Nuxt site, update `@graphql-markdown/nuxt-theme` to 0.2.4.


[Changes][1.43.1]


<a id="1.43.0"></a>
# [1.43.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.43.0) - 2026-11-18

1.43.0 is a security release. It fixes four ways a GraphQL schema could inject HTML, JSX or MDX into generated documentation pages. It also gives DocFX, HonKit, mdBook and Vocs pages a visible title, and fixes several DocFX output issues.

> [!IMPORTANT]
> **Upgrade if you generate docs from a schema you don't fully control**, such as a remote or introspected endpoint, a partner or third-party SDL, or a schema contributors can edit. In earlier versions, text in that schema could become live HTML or MDX in your pages. That meant script in your readers' browsers and, with MDX, code running in your docs build. If you document only your own, trusted schema, you are not exposed, but upgrading is still recommended. Docusaurus users get every fix by updating `@graphql-markdown/docusaurus` to 1.39.3.

### Security 🔒

- **`@graphql-markdown/utils`**: `escapeMDX` decided what counts as code by counting backticks, so a single unmatched backtick turned escaping off for the description text before it. MDX special characters are now always escaped outside real code ([GHSA-x2g8-7ch4-h792](https://github.com/graphql-markdown/graphql-markdown/security/advisories/GHSA-x2g8-7ch4-h792)).
- **`@graphql-markdown/printer-legacy`, `@graphql-markdown/formatters`**: a scalar's `@specifiedBy` URL went into the page unencoded, and a `"` closed the link attribute. Only absolute `http:`/`https:` URLs are printed now, and every formatter encodes the URL for where it writes it ([GHSA-f7q8-26cc-xx7r](https://github.com/graphql-markdown/graphql-markdown/security/advisories/GHSA-f7q8-26cc-xx7r)).
- **`@graphql-markdown/printer-legacy`**: the built-in "Directives" section printed `customDirective` descriptor output unescaped, unlike the description slot. It is now escaped, so descriptor output is always text. This only affects sites that configure `customDirective` ([GHSA-6m8m-x9vx-3f84](https://github.com/graphql-markdown/graphql-markdown/security/advisories/GHSA-6m8m-x9vx-3f84)).
- **`@graphql-markdown/graphql`, `@graphql-markdown/printer-legacy`**: a string argument default containing a newline and backticks could close the generated GraphQL code block. This affected graphql-js 16. Defaults are now printed as escaped, single-line GraphQL values, and code blocks use a fence longer than any backtick run inside them ([GHSA-8r4f-p963-7296](https://github.com/graphql-markdown/graphql-markdown/security/advisories/GHSA-8r4f-p963-7296)).

Thanks to [@oss-security-shopify](https://github.com/oss-security-shopify) for reporting these issues.

> [!NOTE]
> **Output changes from the security fixes:**
> - `customDirective` descriptor output, including `_`/`*` emphasis, is now shown as text in the Directives section.
> - A `@specifiedBy` URL that isn't `http:`/`https:` no longer prints a link. A URL that is only a domain gains a trailing slash.
> - Defaults on non-null types (`String!`, `[String]!`) and string defaults of custom scalars are now printed quoted. That is valid SDL; before, the quotes were missing.

### Fixed 🐛

- 📘 **DocFX formatter**: pages render a visible title ([#3601](https://github.com/graphql-markdown/graphql-markdown/pull/3601)), admonitions use clean DocFX alert syntax ([#3604](https://github.com/graphql-markdown/graphql-markdown/pull/3604)), `toc.yml` entries are sorted deterministically ([#3605](https://github.com/graphql-markdown/graphql-markdown/pull/3605)), and field headings are anchored on the field name ([#3603](https://github.com/graphql-markdown/graphql-markdown/pull/3603)).
- 🔗 **`@graphql-markdown/printer-legacy`**: with `docOptions.sectionHeaderId: false`, field and argument names are printed without a link, instead of a dead `#` link that jumped to the top of the page ([#3602](https://github.com/graphql-markdown/graphql-markdown/pull/3602)).

### Changed 🔧

- 🏷️ **Page titles**: the new optional `formatMDXTitle` formatter function prints a visible page title after the front matter, for frameworks that don't render the front matter `title`. DocFX, HonKit, mdBook and Vocs now use it ([#3601](https://github.com/graphql-markdown/graphql-markdown/pull/3601), [#3610](https://github.com/graphql-markdown/graphql-markdown/pull/3610), [#3611](https://github.com/graphql-markdown/graphql-markdown/pull/3611), [#3612](https://github.com/graphql-markdown/graphql-markdown/pull/3612)). The title is printed in a new `title` page section, so `title` is now a reserved section id: a decorator with the id `title` is rejected.

### Package Versions 📦

| Package | Version | Registry |
|---|---|---|
| @graphql-markdown/core | 1.27.0 | npm, JSR |
| @graphql-markdown/utils | 1.14.3 | npm, JSR |
| @graphql-markdown/graphql | 1.3.6 | npm, JSR |
| @graphql-markdown/helpers | 1.2.6 | npm, JSR |
| @graphql-markdown/formatters | 1.2.3 | npm, JSR |
| @graphql-markdown/printer-legacy | 1.20.0 | npm, JSR |
| @graphql-markdown/diff | 1.1.25 | npm, JSR |
| @graphql-markdown/telemetry | 0.2.1 | npm, JSR |
| @graphql-markdown/types | 1.18.0 | npm, JSR |
| @graphql-markdown/logger | 1.1.5 | npm, JSR |
| @graphql-markdown/cli | 1.2.3 | npm |
| @graphql-markdown/docusaurus | 1.39.3 | npm |
| @graphql-markdown/nuxt-theme | 0.2.3 | npm |
| create-graphql-markdown-docs | 1.1.3 | npm |

🔍 **Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.42.0...1.43.0


[Changes][1.43.0]


<a id="1.42.0"></a>
# [1.42.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.42.0) - 2026-11-15

1.42.0 sends less telemetry, fixes a slow-regex issue in `@graphql-markdown/utils`, and fixes generated pages for DocFX and Vocs.

> [!NOTE]
> **`@graphql-markdown/telemetry` 0.2.0.** Telemetry now reports the package version as `major.minor` only (for example `1.42`), and no longer sends how many schema pointers or metatags a configuration has ([#3533](https://github.com/graphql-markdown/graphql-markdown/pull/3533), [#3543](https://github.com/graphql-markdown/graphql-markdown/pull/3543)). See [Telemetry](https://graphql-markdown.dev/docs/telemetry) for what is collected and how to opt out.

### Fixed 🐛

- 🔒 **`@graphql-markdown/utils`**: `stringCaseBuilder` (behind `kebabCase` and `startCase`, used for page slugs and titles) could take polynomial time on long runs of letters and digits (ReDoS). Word splitting now runs in linear time with the same output ([#3547](https://github.com/graphql-markdown/graphql-markdown/pull/3547)).
- 📘 **DocFX formatter**: the injected `uid` was indented, which made the front matter invalid YAML. DocFX reported `invalid-yaml-header` and dropped the page's `uid` and `title`. `uid` is now a top-level key ([#3589](https://github.com/graphql-markdown/graphql-markdown/pull/3589)).
- ⚡ **Vocs formatter**: generated pages had no visible title, because Vocs only uses the front matter `title` for the browser tab. Pages now start with a `# Title` heading ([#3590](https://github.com/graphql-markdown/graphql-markdown/pull/3590)).

### Changed 🔧

- 🧩 **`@graphql-markdown/graphql`**: document loaders are all imported before any is registered, so a loader that fails to import no longer leaves the others half-configured ([#3575](https://github.com/graphql-markdown/graphql-markdown/pull/3575)).
- 🎨 **Nuxt theme**: code cards no longer rely on `!important` to override Shiki's colours, so your own styles can override them. It now requires `@nuxt/kit` `^4.6.4`, `shiki` `^4.6.0` and `tailwindcss` `^4.3.5` ([#3576](https://github.com/graphql-markdown/graphql-markdown/pull/3576)).

### Package Versions 📦

| Package | Version | Registry |
|---|---|---|
| @graphql-markdown/core | 1.26.1 | npm, JSR |
| @graphql-markdown/utils | 1.14.2 | npm, JSR |
| @graphql-markdown/graphql | 1.3.5 | npm, JSR |
| @graphql-markdown/helpers | 1.2.5 | npm, JSR |
| @graphql-markdown/formatters | 1.2.2 | npm, JSR |
| @graphql-markdown/printer-legacy | 1.19.4 | npm, JSR |
| @graphql-markdown/diff | 1.1.24 | npm, JSR |
| @graphql-markdown/telemetry | 0.2.0 | npm, JSR |
| @graphql-markdown/cli | 1.2.2 | npm |
| @graphql-markdown/docusaurus | 1.39.2 | npm |
| @graphql-markdown/nuxt-theme | 0.2.2 | npm |
| create-graphql-markdown-docs | 1.1.2 | npm |

`@graphql-markdown/types` (1.17.1) and `@graphql-markdown/logger` (1.1.4) are unchanged.

🔍 **Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.41.0...1.42.0

[Changes][1.42.0]


<a id="1.41.0"></a>
# [1.41.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.41.0) - 2026-10-29

1.41.0 publishes the GraphQL-Markdown libraries on [JSR](https://jsr.io/@graphql-markdown), so you can generate documentation from Deno, Bun or Node.js with the API, without the CLI.

> [!IMPORTANT]
> **`@graphql-markdown/core` 1.26.0: `ASSET_HOMEPAGE_LOCATION` is now a symbol.** It used to be the path of the default homepage template. It is now a `unique symbol` that means "use the built-in homepage template", and `Options.homepageLocation` is typed `string | symbol`. If your code reads `ASSET_HOMEPAGE_LOCATION` or `homepageLocation` as a file path (for example with `fs.readFile`), check for the symbol first. A string path still loads your own template, and the generated file name is unchanged. The CLI, the Docusaurus plugin and the Nuxt theme need no change ([#3486](https://github.com/graphql-markdown/graphql-markdown/pull/3486)).

> [!IMPORTANT]
> **Node.js 22.18 or above is required.** Every package (libraries, CLI, Docusaurus plugin, Nuxt theme and scaffolder) now declares `node >=22.18.0`, up from 22.12, because `@graphql-tools/load` 9 and `@graphql-tools/utils` 13 require it ([#3514](https://github.com/graphql-markdown/graphql-markdown/pull/3514)).

### What's New ✨

🦕 **GraphQL-Markdown on JSR.** `types`, `utils`, `logger`, `graphql`, `helpers`, `formatters`, `printer-legacy`, `diff`, `telemetry` and `core` are now published on [jsr.io](https://jsr.io/@graphql-markdown) as TypeScript source, alongside npm.

```shell
deno add jsr:@graphql-markdown/core   # Deno
npx jsr add @graphql-markdown/core    # Node.js
bunx jsr add @graphql-markdown/core   # Bun
```

The JSR packages target GraphQL.js 17. Optional features keep loading their package on first use: `graphql-config`, `prettier` and `@graphql-markdown/diff` are not installed with `core`. On Deno they are fetched from npm or JSR at runtime, which needs `--allow-import`. The CLI, the Docusaurus plugin, the Nuxt theme and the scaffolder stay on npm ([#3486](https://github.com/graphql-markdown/graphql-markdown/pull/3486)).

> 📖 Docs: https://graphql-markdown.dev/docs/advanced/jsr

🧰 **Use the API.** Get started now shows how to generate docs from a script with `buildConfig` and `generateDocFromSchema`, without the CLI or a framework plugin ([#3486](https://github.com/graphql-markdown/graphql-markdown/pull/3486)).

> 📖 Docs: https://graphql-markdown.dev/docs/get-started#use-the-api

### Changed 🔧

- 📦 **`@graphql-markdown/types`**: type declarations are shipped from `dist` and the `src` folder is no longer in the npm package. The package no longer depends on `graphql-config` ([#3486](https://github.com/graphql-markdown/graphql-markdown/pull/3486)).
- 🧩 **`@graphql-markdown/graphql`**: `graphql-config` is declared as an optional peer dependency. It was used without being declared ([#3486](https://github.com/graphql-markdown/graphql-markdown/pull/3486)).
- 🏗️ **Scaffolder**: the markdown and Docusaurus templates accept `graphql` 17 and `@graphql-tools/graphql-file-loader` 9, and require `graphql-config` `^5.1.8` ([#3487](https://github.com/graphql-markdown/graphql-markdown/pull/3487), [#3492](https://github.com/graphql-markdown/graphql-markdown/pull/3492)).
- 🔌 **`@graphql-tools` 8 or 9**: `graphql`, `types` and `diff` accept `@graphql-tools/load` 8 or 9, `@graphql-tools/utils` 12 or 13 and `@graphql-tools/graphql-file-loader` 8 or 9, so projects still on the 8.x loaders keep a single copy. New installs get 9. The JSR packages use the 9.x line ([#3506](https://github.com/graphql-markdown/graphql-markdown/pull/3506), [#3514](https://github.com/graphql-markdown/graphql-markdown/pull/3514)).


### Package Versions 📦

| Package | Version | Registry |
|---|---|---|
| @graphql-markdown/core | 1.26.0 | npm, JSR |
| @graphql-markdown/types | 1.17.1 | npm, JSR |
| @graphql-markdown/utils | 1.14.1 | npm, JSR |
| @graphql-markdown/graphql | 1.3.4 | npm, JSR |
| @graphql-markdown/logger | 1.1.4 | npm, JSR |
| @graphql-markdown/helpers | 1.2.4 | npm, JSR |
| @graphql-markdown/formatters | 1.2.1 | npm, JSR |
| @graphql-markdown/printer-legacy | 1.19.3 | npm, JSR |
| @graphql-markdown/diff | 1.1.23 | npm, JSR |
| @graphql-markdown/telemetry | 0.1.1 | npm, JSR |
| @graphql-markdown/cli | 1.2.1 | npm |
| @graphql-markdown/docusaurus | 1.39.1 | npm |
| @graphql-markdown/nuxt-theme | 0.2.1 | npm |
| create-graphql-markdown-docs | 1.1.1 | npm |

🔍 **Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.40.0...1.41.0


[Changes][1.41.0]


<a id="1.40.0"></a>
# [1.40.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.40.0) - 2026-10-13

1.40.0 introduces **anonymous usage telemetry** (opt-out), polishes the reference pages of the Nuxt theme (`@graphql-markdown/nuxt-theme` 0.2.0), adds a generic MDX preset, and lets `create-graphql-markdown-docs` scaffold plain Markdown and MDX projects.

### What's New

**Anonymous usage telemetry.** GraphQL-Markdown now reports which loaders, formatters and settings are used, plus the page count, duration and error type of each generation. Nothing from your schema is sent, and neither are your error messages or any identifier. Custom strings, paths and URLs are masked before sending, and the IP address is never read. A notice explains this on the first run, and a one-line reminder prints on later runs. To opt out, use any of these:

- `DO_NOT_TRACK=1` or `GRAPHQL_MARKDOWN_TELEMETRY_DISABLED=1`
- `gqlmd telemetry disable` (`gqlmd telemetry status` shows the current state)
- `telemetry: false` in your config, or `--no-telemetry`

> Docs: https://graphql-markdown.dev/docs/telemetry

**Nuxt theme 0.2.0: a more readable API reference.**

- **Schema homepage as the intro.** The homepage (`generated.md`) now renders its title and body as the intro above the single-page reference, and on the `api`/`entity` landing page. A new `homepage` option in `createGenerateDocs({ homepage })` takes a custom template path, or `false` to disable the homepage. The sidebar's "GraphQL API" link scrolls back to the intro ([#3432](https://github.com/graphql-markdown/graphql-markdown/pull/3432)).
- **Sidebar follows your scroll.** On the single-page reference (`flat` hierarchy), the sidebar highlights the entry at the top of the screen, keeps it in view, and updates the URL hash, so reloading returns to the same entry ([#3428](https://github.com/graphql-markdown/graphql-markdown/pull/3428)).
- **Same code box for every type.** Every type now shows the same tabbed code box with its kind badge, including types that only have SDL ([#3427](https://github.com/graphql-markdown/graphql-markdown/pull/3427)).
- **Example variables.** An `Example Variables` section is shown under the example query, with its own copy button ([#3429](https://github.com/graphql-markdown/graphql-markdown/pull/3429)).
- **Pinned code boxes.** On the single-page reference, each entry's code box starts level with the entry title and stays pinned while you scroll through that entry ([#3430](https://github.com/graphql-markdown/graphql-markdown/pull/3430)).
- **Sticky footer.** On reference pages the footer stays at the bottom of the screen and spans the full width. The new `--gqlmd-footer-height` CSS variable sets its height ([#3433](https://github.com/graphql-markdown/graphql-markdown/pull/3433)).

> Docs: https://graphql-markdown.dev/docs/advanced/nuxt-theme

**Generic MDX preset.** `@graphql-markdown/formatters/mdx` writes framework-neutral `.mdx` pages: plain HTML, no components, and internal links relative to each page ([#3443](https://github.com/graphql-markdown/graphql-markdown/pull/3443)).

**Markdown and MDX scaffolds.** `create-graphql-markdown-docs --framework markdown` or `--framework mdx` creates a project that only generates the docs, with no site. `--framework mdx` also works when adding GraphQL-Markdown to an existing project. `generic` and `markdown` are accepted as aliases of each other ([#3444](https://github.com/graphql-markdown/graphql-markdown/pull/3444)). When the scaffolder adds GraphQL-Markdown to an existing project, the script it creates is now named `gqlmd` instead of `docs:api` ([#3446](https://github.com/graphql-markdown/graphql-markdown/pull/3446)).

### Fixed

- **Links with a root `baseURL`**: with `baseURL` set to `.` or `/`, presets that rewrite links to relative file paths (mkdocs, mdbook, mdx) no longer rewrite links that don't point at generated pages, such as `/guides/auth`, `/img/logo.png` or `//cdn…`. A configured `linkRoot` is now taken into account ([#3443](https://github.com/graphql-markdown/graphql-markdown/pull/3443)).
- **Scaffolder**: when adding GraphQL-Markdown at the root of a pnpm or Yarn 1 monorepo, dev dependencies are added with the workspace-root flag, so the install no longer fails ([#3442](https://github.com/graphql-markdown/graphql-markdown/pull/3442)).
- **Scaffolder**: the command printed as the next step after wiring an existing site is now `npx -p @graphql-markdown/cli@latest gqlmd graphql-to-doc`. Before, `npx` could reuse an old cached CLI that had no `graphql-config`, so `.graphqlrc` was ignored ([#3426](https://github.com/graphql-markdown/graphql-markdown/pull/3426)).
- **Core**: when `graphql-config` fails to load, the log now shows the actual error instead of always reporting a missing module ([#3426](https://github.com/graphql-markdown/graphql-markdown/pull/3426)).

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/telemetry | 0.1.0 |
| @graphql-markdown/nuxt-theme | 0.2.0 |
| @graphql-markdown/core | 1.25.0 |
| @graphql-markdown/utils | 1.14.0 |
| @graphql-markdown/formatters | 1.2.0 |
| @graphql-markdown/cli | 1.2.0 |
| @graphql-markdown/docusaurus | 1.39.0 |
| @graphql-markdown/printer-legacy | 1.19.2 |
| @graphql-markdown/graphql | 1.3.3 |
| @graphql-markdown/helpers | 1.2.3 |
| @graphql-markdown/diff | 1.1.22 |
| create-graphql-markdown-docs | 1.1.0 |
| @graphql-markdown/types | 1.17.0 |
| @graphql-markdown/logger | 1.1.3 |

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.39.0...1.40.0



[Changes][1.40.0]


<a id="1.39.0"></a>
# [1.39.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.39.0) - 2026-10-10

1.39.0 brings `create-graphql-markdown-docs` to **1.0.0**: the same command that creates a new docs site now also adds GraphQL-Markdown to a site you already have 🚀 

### What's New

**`create-graphql-markdown-docs` 1.0.0: add GraphQL-Markdown to an existing site.** Run it inside your project:

```shell
cd my-docs-site
npm create graphql-markdown-docs@latest
```

The command picks its mode from the target folder. An empty folder gets a new Nuxt or Docusaurus site, as before. A folder that already holds a project gets GraphQL-Markdown wired in:

- It detects the framework from `package.json`, or asks. Supported: Docusaurus, Astro Starlight, Fumadocs, Vocs, HonKit, Hugo, MkDocs, DocFX, mdBook, Nuxt, and `generic` for any other Markdown/MDX site.
- It asks for your schema (path, glob or URL) and the output folder, which is never guessed, and suggests the right `linkRoot` for the framework.
- It writes a `.graphqlrc` and a `docs:api` script, then prints the one step left for your framework, such as a sidebar entry.
- It never edits your framework config and never overwrites a file. If you already have a GraphQL config, it prints the block to merge instead.
- It installs nothing unless you pass `--install`. `--dry-run` previews the changes.

For CI or scripts:

```shell
npm create graphql-markdown-docs@latest . -- --yes --schema ./schema.graphql --output src/content/docs/api --install
```

> Docs: https://graphql-markdown.dev/docs/get-started#with-the-scaffolder-recommended

**Scaffolder prompts and flags.** Pass the target as a positional argument (`npm create graphql-markdown-docs my-docs`). Added `--help`/`-h`, `--version`/`-v`, `-y`, and `--new` / `--existing` to force a mode. The package manager now comes from the command you ran (`pnpm create`, `bun create`, …) before lockfiles ([#3401](https://github.com/graphql-markdown/graphql-markdown/pull/3401), [#3418](https://github.com/graphql-markdown/graphql-markdown/pull/3418)).

### Fixed

- **Scaffolder**: pressing Enter at the "Where should we create your project?" prompt now accepts the default `my-graphql-docs` instead of failing validation. Ctrl+C exits from every prompt instead of skipping it ([#3401](https://github.com/graphql-markdown/graphql-markdown/pull/3401)).
- **Scaffolder**: new projects get a `.gitignore` again. It was stripped from the published package, so the first commit included `node_modules` ([#3409](https://github.com/graphql-markdown/graphql-markdown/pull/3409)).
- **Scaffolder**: scaffolding into an existing empty folder such as `.` copies in place instead of recreating your current directory, and the default "My API" title no longer crashes the config writers ([#3409](https://github.com/graphql-markdown/graphql-markdown/pull/3409)).
- **Scaffolder**: `github:` schema sources read their token from `GITHUB_TOKEN`, and `.json` / `.ts` schemas no longer trigger false SDL warnings ([#3409](https://github.com/graphql-markdown/graphql-markdown/pull/3409)).
- **Scaffolder**: code-first (`.ts` / `.js`) schemas are referenced in place, so their relative imports keep working. `--title` also sets the Docusaurus navbar title, and unexpected extra arguments are rejected ([#3412](https://github.com/graphql-markdown/graphql-markdown/pull/3412)).
- **Nuxt theme**: `nuxi typecheck` no longer warns that `vue-router/volar/sfc-route-blocks` can't be resolved ([#3402](https://github.com/graphql-markdown/graphql-markdown/pull/3402)).

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/docusaurus | 1.38.1 |
| @graphql-markdown/core | 1.24.1 |
| @graphql-markdown/printer-legacy | 1.19.1 |
| @graphql-markdown/types | 1.16.1 |
| @graphql-markdown/cli | 1.1.2 |
| @graphql-markdown/diff | 1.1.21 |
| @graphql-markdown/formatters | 1.1.3 |
| @graphql-markdown/graphql | 1.3.2 |
| @graphql-markdown/helpers | 1.2.2 |
| @graphql-markdown/logger | 1.1.2 |
| @graphql-markdown/utils | 1.13.3 |
| create-graphql-markdown-docs | 1.0.0 |
| @graphql-markdown/nuxt-theme | 0.1.3 |

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.38.1...1.39.0


[Changes][1.39.0]


<a id="1.38.1"></a>
# [1.38.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.1) - 2026-10-08

1.38.1 fixes `@graphql-markdown/nuxt-theme`, which did not work when installed from npm. If you use the Nuxt theme, upgrade to `0.1.2`. No other package changes.

### Fixed

- **Nuxt theme**: `0.1.1` crashed on startup with `Cannot find module '../constants'`, because a source file was missing from the published package ([#3393](https://github.com/graphql-markdown/graphql-markdown/pull/3393)).
- **Nuxt theme**: the theme's own formatter was silently ignored in projects that installed it from npm, so generated pages used the default formatter instead. Pages lost the `kind` frontmatter that `flat` hierarchy navigation groups by, and badges lost their per-type styling ([#3393](https://github.com/graphql-markdown/graphql-markdown/pull/3393)).

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/nuxt-theme | 0.1.2 |

All other packages are unchanged from [1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0).

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.38.0...1.38.1


[Changes][1.38.1]


<a id="1.38.0"></a>
# [1.38.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.38.0) - 2026-10-08

1.38.0 adds two ways to start a project:

- A one-command scaffolder: `npm create graphql-markdown-docs`.
- A Nuxt theme for GraphQL API reference sites.

It also adds a config lifecycle hook, and fixes filename collisions under the `flat` hierarchy.

> [!IMPORTANT]
> **[`flat` hierarchy](https://graphql-markdown.dev/docs/settings#printtypeoptions): generated filenames change.** The entity kind now prefixes each filename. For example, `user.mdx` becomes `objects-user.mdx` or `queries-user.mdx`. Before, a `type User` and a `Query.user` field wrote to the same file, and one silently overwrote the other. Cross-reference links are updated to match. If you link to these pages from outside the generated docs, update those links ([#3342](https://github.com/graphql-markdown/graphql-markdown/pull/3342)).

### What's New

**`create-graphql-markdown-docs`: scaffold a docs site in one command.**

```shell
npm create graphql-markdown-docs@latest                            # Nuxt (default)
npm create graphql-markdown-docs@latest -- --framework docusaurus  # Docusaurus
```

The Docusaurus starter replaces the standalone [graphql-markdown/template](https://github.com/graphql-markdown/template) repo. It now lives in the monorepo and is tested in CI, so it stays in sync with each release. It ships with a bundled local schema. `.graphqlrc` is rewritten for whichever loader your schema needs: URL, JSON, code, git or GitHub ([#3380](https://github.com/graphql-markdown/graphql-markdown/pull/3380)).

**`@graphql-markdown/nuxt-theme`: a Nuxt layer for API reference sites.** It's built on Nuxt Content and Nuxt UI:

- Two-column reference layout, with navigation and search.
- Docs are regenerated automatically on `dev` and `build`.
- Customizable through `app.config.ts` (`gqlmd.*`), `--gqlmd-*` CSS variables, and the `gqlmd-swizzle` CLI.
- Supports the `api`, `entity` and `flat` hierarchies ([#3380](https://github.com/graphql-markdown/graphql-markdown/pull/3380)).

> Docs: https://graphql-markdown.dev/docs/advanced/nuxt-theme
> Demo: https://github.com/graphql-markdown/demo-nuxt

**Other additions:**

- **Core**: new [`afterConfigBuildHook` event](https://graphql-markdown.dev/docs/advanced/hook-recipes). It fires once the final configuration has been resolved ([#3341](https://github.com/graphql-markdown/graphql-markdown/pull/3341)).
- **Core / Types**: formatters' [`formatMDXFrontmatter`](https://graphql-markdown.dev/docs/advanced/integration-with-frameworks#custom-mdx-formatter) receives an optional `context` with the page's entity kind, so frontmatter can vary by entity ([#3380](https://github.com/graphql-markdown/graphql-markdown/pull/3380)).
- **Printer**: [`Printer.printBadge`](https://graphql-markdown.dev/api/printer-legacy/printer#printbadge) renders a single badge through the configured formatter ([#3323](https://github.com/graphql-markdown/graphql-markdown/pull/3323)).

### Fixed

- **Core**: same-named entities of different kinds no longer collide under the `flat` hierarchy (see the note above) ([#3342](https://github.com/graphql-markdown/graphql-markdown/pull/3342)).

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/docusaurus | 1.38.0 |
| @graphql-markdown/core | 1.24.0 |
| @graphql-markdown/printer-legacy | 1.19.0 |
| @graphql-markdown/types | 1.16.0 |
| @graphql-markdown/cli | 1.1.1 |
| @graphql-markdown/diff | 1.1.20 |
| @graphql-markdown/formatters | 1.1.2 |
| @graphql-markdown/graphql | 1.3.1 |
| @graphql-markdown/helpers | 1.2.1 |
| @graphql-markdown/logger | 1.1.1 |
| @graphql-markdown/utils | 1.13.2 |
| create-graphql-markdown-docs | 0.1.1 🆕 |
| @graphql-markdown/nuxt-theme | 0.1.1 🆕 |

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.37.0...1.38.0

[Changes][1.38.0]


<a id="1.37.0"></a>
# [1.37.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.37.0) - 2026-09-17

1.37.0 adds `decorators`, a more flexible way to add custom content to type pages, and deprecates `customDirective` in its favor. Nothing breaks: existing `customDirective` configs keep working unchanged, and migrating is optional.

### What's New

**`decorators`: predicate-driven content for type pages.** With `customDirective`, custom content could only be triggered by a schema directive. `decorators` drops that restriction — a decorator picks the nodes it applies to with a predicate function `(type, options) => boolean`, so it can react to a directive, a node's kind (query, object, enum, ...), or any combination of those, not just "this directive is present." It can still render a titled section exactly like `customDirective` did, and can now also splice content into a smaller slot, such as a badge next to a heading or a line appended to a description.

Here's a decorator that renders an HTTP response table for fields carrying a repeatable `@httpResponse` directive — the kind of thing `customDirective` handled today, expressed the new way:

```js title="docusaurus.config.js"
const { getDirectiveFromSchema, getTypeDirectiveValuesList, hasDirectiveNamed } = require("@graphql-markdown/graphql");

decorators: {
  responses: {
    predicate: hasDirectiveNamed("httpResponse"),
    title: "Responses",
    position: { after: "metadata" },
    resolve: (type, options) => {
      const directive = getDirectiveFromSchema("httpResponse", options);
      return directive ? getTypeDirectiveValuesList(directive, type) : [];
    },
    render: (values) => [
      "| Code | Description |",
      "| ---- | ----------- |",
      ...values.map((v) => `| \`${v.code}\` | ${v.description ?? ""} |`),
    ].join("\n"),
  },
}
```

Given a schema field marked `@httpResponse(code: 200, description: "OK") @httpResponse(code: 404, description: "User not found")`, that field's page gets a `### Responses` section with both rows.

`@graphql-markdown/graphql` exports the building blocks used above (`getDirectiveFromSchema`, `getTypeDirectiveValues`/`List`, `getTypeDirectiveArgValue`, and predicate helpers like `hasDirectiveNamed`, `and`, `or`, `not`, `isEntity`), and `@graphql-markdown/helpers` adds a ready-made `withDirective` decorator for the common case. Full reference and a step-by-step migration guide from `customDirective`: [docs/advanced/decorators](https://graphql-markdown.dev/docs/advanced/decorators) ([#3312](https://github.com/graphql-markdown/graphql-markdown/issues/3312)).

**Other additions:**

- **GraphQL**: `getTypeDirectiveValuesList` reads the values of a repeatable directive off a type ([#3274](https://github.com/graphql-markdown/graphql-markdown/issues/3274)).
- **Logger / CLI**: the logger now accepts a pre-built instance, and CLI `cliOptions` are optional ([#3283](https://github.com/graphql-markdown/graphql-markdown/issues/3283)).
- **Core**: `Renderer`/`getRenderer` consolidate their parameters into a single options object ([#3302](https://github.com/graphql-markdown/graphql-markdown/issues/3302)).

### Deprecated

- **Core**: `customDirective` is deprecated in favor of `decorators` above. It is not going away in this release and keeps working exactly as before — there's nothing you need to change today. When you're ready, the [migration guide](https://graphql-markdown.dev/docs/advanced/decorators#migrating-from-customdirective) walks through converting an existing config ([#3312](https://github.com/graphql-markdown/graphql-markdown/issues/3312)).

### Fixed

- **GraphQL**: support graphql-js v17's `GraphQLField`/`GraphQLArgument` shape change ([#3319](https://github.com/graphql-markdown/graphql-markdown/pull/3319)).

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/docusaurus | 1.37.0 |
| @graphql-markdown/core | 1.23.0 |
| @graphql-markdown/printer-legacy | 1.18.0 |
| @graphql-markdown/types | 1.15.0 |
| @graphql-markdown/graphql | 1.3.0 |
| @graphql-markdown/helpers | 1.2.0 |
| @graphql-markdown/logger | 1.1.0 |
| @graphql-markdown/cli | 1.1.0 |
| @graphql-markdown/formatters | 1.1.1 |
| @graphql-markdown/utils | 1.13.1 |
| @graphql-markdown/diff | 1.1.19 |

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.36.0...1.37.0

[Changes][1.37.0]


<a id="1.36.0"></a>
# [1.36.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.36.0) - 2026-09-04

1.36.0 makes the output destination pluggable: [`outputAdapter`](https://graphql-markdown.dev/docs/settings#outputadapter) lets the generator write somewhere other than the local filesystem — object storage, a CMS, an in-memory bundle — while the filesystem stays the default. It also switches section header IDs to the syntax native to each target framework, which changes generated output by default.

### 💥 Breaking Change

- **Formatters**: `formatMDXPermalink` is now a required member of the [`Formatter`](https://graphql-markdown.dev/api/formatters/defaults#formatmdxpermalink) interface. The built-in presets are unaffected; a [custom formatter](https://graphql-markdown.dev/docs/settings#formatter) written in TypeScript must implement it to type-check — spreading a built-in preset is the easiest way. At runtime a default permalink format is applied, so JavaScript formatters keep working ([#3255](https://github.com/graphql-markdown/graphql-markdown/issues/3255)).

### What's New

- **Core**: pluggable `outputAdapter` sends generated pages to a destination other than the local filesystem. [`fsOutputAdapter`](https://graphql-markdown.dev/api/utils/fs#fsoutputadapter) remains the default, so existing setups are unchanged, and formatter lifecycle hooks write through the same adapter — post-processed pages follow the output instead of silently landing on disk ([#3238](https://github.com/graphql-markdown/graphql-markdown/issues/3238), [#3258](https://github.com/graphql-markdown/graphql-markdown/issues/3258)). See the [output adapter guide](https://graphql-markdown.dev/docs/advanced/output-adapter).
- **Formatters**: section header IDs now use each framework's native syntax — `{/* #ID */}` on Docusaurus 3.10 and later, `[#ID]` on Fumadocs, escaped `\{#ID\}` on Starlight and Vocs, and the classic `{#ID}` elsewhere. Since `docOptions.sectionHeaderId` defaults to `true`, this changes generated output without any config change: set it to `false` to restore the previous behaviour, or override `formatMDXPermalink` in a custom formatter ([#3255](https://github.com/graphql-markdown/graphql-markdown/issues/3255)).

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/docusaurus | 1.36.0 |
| @graphql-markdown/core | 1.22.0 |
| @graphql-markdown/printer-legacy | 1.17.0 |
| @graphql-markdown/types | 1.14.0 |
| @graphql-markdown/utils | 1.13.0 |
| @graphql-markdown/graphql | 1.2.5 |
| @graphql-markdown/cli | 1.0.3 |
| @graphql-markdown/diff | 1.1.18 |
| @graphql-markdown/helpers | 1.1.3 |
| @graphql-markdown/logger | 1.0.10 |
| @graphql-markdown/formatters | 1.1.0 |

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.35.2...1.36.0

[Changes][1.36.0]


<a id="1.35.2"></a>
# [1.35.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.2) - 2026-08-30

1.35.2 introduces support for **GraphQL.js v17**. It also adds some minor fixes and improvements to Fumadocs, Astro Starlight, and Vocs formatters.

### Bug Fixes 🐛

- **Fumadocs formatter**: drop `.mdx` extension from links ([#3218](https://github.com/graphql-markdown/graphql-markdown/issues/3218)).
- **Astro Starlight formatter**: remove `index.md` file generation ([#3239](https://github.com/graphql-markdown/graphql-markdown/issues/3239)).

### Maintenance 🧹

- Add support for GraphQL.js v17 ([#3240](https://github.com/graphql-markdown/graphql-markdown/issues/3240)).
- **Vocs formatter**: use Vocs native text directive for badge instead of MUI chip component ([#3248](https://github.com/graphql-markdown/graphql-markdown/issues/3248)).

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/docusaurus | 1.35.2 |
| @graphql-markdown/core | 1.21.2 |
| @graphql-markdown/printer-legacy | 1.16.2 |
| @graphql-markdown/types | 1.13.2 |
| @graphql-markdown/utils | 1.12.2 |
| @graphql-markdown/graphql | 1.2.4 |
| @graphql-markdown/cli | 1.0.2 |
| @graphql-markdown/diff | 1.1.17 |
| @graphql-markdown/helpers | 1.1.2 |
| @graphql-markdown/logger | 1.0.9 |
| @graphql-markdown/formatters | 1.0.2 |

**Full Changelog (draft)**: https://github.com/graphql-markdown/graphql-markdown/compare/1.35.1...1.35.2

[Changes][1.35.2]


<a id="1.35.1"></a>
# [1.35.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.1) - 2026-08-20

1.35.1 is a maintenance release: it fixes internal link generation in the DocFX, mdBook and Starlight formatters, refines directive location resolution in the GraphQL introspection layer, and refreshes dependencies (Commander v15, `graphql` 16.14.2).

### Bug Fixes 🐛

- **DocFX formatter**: rewrite absolute internal links to relative paths ([#2995](https://github.com/graphql-markdown/graphql-markdown/issues/2995)).
- **mdBook formatter**: rewrite internal links to relative paths ([#2994](https://github.com/graphql-markdown/graphql-markdown/issues/2994)).
- **Starlight formatter**: drop the `.mdx` extension from generated links ([#2996](https://github.com/graphql-markdown/graphql-markdown/issues/2996)).
- **GraphQL**: skip directive locations for AST nodes without one, resolving the location without throwing ([#3214](https://github.com/graphql-markdown/graphql-markdown/issues/3214)).

### Maintenance 🧹

- Upgrade `commander` to v15 ([#3073](https://github.com/graphql-markdown/graphql-markdown/issues/3073)).
- Remove dead code and tighten unused-export configuration in `core` and `printer-legacy` ([#3103](https://github.com/graphql-markdown/graphql-markdown/issues/3103), [#3106](https://github.com/graphql-markdown/graphql-markdown/issues/3106)).

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/docusaurus | 1.35.1 |
| @graphql-markdown/core | 1.21.1 |
| @graphql-markdown/printer-legacy | 1.16.1 |
| @graphql-markdown/types | 1.13.1 |
| @graphql-markdown/utils | 1.12.1 |
| @graphql-markdown/graphql | 1.2.3 |
| @graphql-markdown/cli | 1.0.1 |
| @graphql-markdown/diff | 1.1.16 |
| @graphql-markdown/helpers | 1.1.1 |
| @graphql-markdown/logger | 1.0.8 |
| @graphql-markdown/formatters | 1.0.1 |

**Full Changelog (draft)**: https://github.com/graphql-markdown/graphql-markdown/compare/1.35.0...1.35.1

[Changes][1.35.1]


<a id="1.35.0"></a>
# [1.35.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.35.0) - 2026-05-31

1.35.0 focuses on [formatter-first integration](https://graphql-markdown.dev/docs/advanced/integration-with-frameworks#supported-formatters): Docusaurus, Astro Starlight, Next.js + Fumadocs, Vocs, HonKit, Hugo, MkDocs, DocFX, and mdBook.
`formatter` is now the canonical setting; `mdxParser` remains a deprecated alias for migration compatibility.
Examples: `@graphql-markdown/formatters/hugo`, `@graphql-markdown/formatters/docusaurus`, `@graphql-markdown/formatters/starlight`.

```yaml
schema: ./schema.graphql
extensions:
  graphql-markdown:
    rootPath: ./content
    baseURL: api
    formatter: "@graphql-markdown/formatters/hugo"
```

> [!WARNING]
> **Removed deprecated options/features (explicit list)**
> - Removed CLI flags: `--noCode`, `--noExample`, `--noRelatedType`.
> - Removed `printTypeOptions` toggles: `codeSection` and `relatedTypeSection`.
> - Removed boolean form of `printTypeOptions.exampleSection` (object config only).
> - Removed deprecated Docusaurus plugin option: `runOnBuild`.
> - Removed deprecated printer event type aliases: `PrintCodeEvent` and `PrintTypeEvent`.
>
> **Use instead (migration mapping)**
> - `--noCode` / `codeSection` -> use `beforeComposePageTypeHook` and remove `code` from `event.output`.
> - `--noExample` / boolean `exampleSection` -> use object `printTypeOptions.exampleSection` config, or remove `example` from `event.output` in `beforeComposePageTypeHook`.
> - `--noRelatedType` / `relatedTypeSection` -> use `beforeComposePageTypeHook` and remove `relations` from `event.output`.
> - `runOnBuild` -> run `graphql-to-doc` explicitly in your docs/build pipeline.

### Package Versions 📦

| Package | Version |
|---|---|
| @graphql-markdown/docusaurus | 1.35.0 |
| @graphql-markdown/core | 1.21.0 |
| @graphql-markdown/printer-legacy | 1.16.0 |
| @graphql-markdown/types | 1.13.0 |
| @graphql-markdown/utils | 1.12.0 |
| @graphql-markdown/graphql | 1.2.2 |
| @graphql-markdown/cli | 1.0.0 |
| @graphql-markdown/diff | 1.1.15 |
| @graphql-markdown/helpers | 1.1.0 |
| @graphql-markdown/logger | 1.0.7 |
| @graphql-markdown/formatters | 1.0.0 |

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.34.0...1.35.0

[Changes][1.35.0]


<a id="1.34.0"></a>
# [1.34.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.34.0) - 2026-04-10

This release is a spring-cleaning pass across GraphQL-Markdown: 🧹 clearing cobwebs from the tooling attic, 🔧 tightening the generation pipeline, and 🚀 shipping a few practical improvements along the way.

### What's New ✨ 

#### `beforeComposePageTypeHook` - Control page section layout

A new lifecycle hook lets you reorder, filter, or hide sections on any generated page before it is rendered. This supersedes the deprecated boolean options `codeSection`, `relatedTypeSection`, and `exampleSection`.

See the [Hook Recipes](https://graphql-markdown.dev/docs/advanced/hook-recipes#reorder-or-hide-sections-before-page-composition) documentation for usage examples.

Using deprecated CLI flags or config options (`--noCode`, `--noRelatedType`, `--noExample`, `codeSection`, `relatedTypeSection`) will now emit a visible warning at runtime to help with migration.

#### Namespace wrapping in code snippets

Operations that belong to a namespace (introduced in [1.33.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.33.0)) now render their code snippets wrapped in the correct namespace block, giving a more accurate representation of the schema structure (reported in [#2717 (comment)](https://github.com/graphql-markdown/graphql-markdown/issues/2717#issuecomment-4022069486) by [@marshmn](https://github.com/marshmn)).

#### Docusaurus `<details>` MDX implementation update

The Docusaurus package updates its MDX handling for `<details>` blocks to align with the official Docusaurus implementation.

### Bug Fixes 🐛 

- **Namespace detection regression** ([#2809](https://github.com/graphql-markdown/graphql-markdown/issues/2809)): fields whose return type is the root operation type (for example, a `Mutation` field returning `Mutation`) were incorrectly classified as namespace containers. This caused those fields to be omitted from operation lists and the root type to be stripped from the objects map. Fixed in `@graphql-markdown/graphql` (reported in [#2803](https://github.com/graphql-markdown/graphql-markdown/pull/2803) by [@artiom](https://github.com/artiom)).

### Breaking / Deprecations ⚠️ 

- `relatedTypeSection`, `codeSection` and `exampleSection` (boolean) are deprecated - use `beforeComposePageTypeHook` to hide the related-types section.
- `runOnBuild` is deprecated and will be removed in a future release. Use the `graphql-to-doc` CLI command instead.
- `PrinterEvent` enum is deprecated in favour of `ICancellableEvent`.
- Potential breaking change: all section printer functions now return structured `PageSection` objects instead of raw strings.

### Internal / Architecture 🧰 

- Event base classes (`CancellableEvent`, `DataEvent`, `DataOutputEvent`) moved from `@graphql-markdown/core` -> `@graphql-markdown/utils`, making them available to downstream consumers.
- Print event implementations (`PrintCodeEvent`, `PrintTypeEvent`, `BeforeComposePageTypeEvent`) moved to `@graphql-markdown/printer-legacy`.
- `@graphql-markdown/types` promoted from `devDependencies` -> `dependencies` across all packages.

### Package Versions 📦 

| Package | Version |
|---|---|
| `@graphql-markdown/docusaurus` | `1.34.0` |
| `@graphql-markdown/core` | `1.20.0` |
| `@graphql-markdown/printer-legacy` | `1.15.0` |
| `@graphql-markdown/types` | `1.12.0` |
| `@graphql-markdown/utils` | `1.11.0` |
| `@graphql-markdown/graphql` | `1.2.1` |
| `@graphql-markdown/cli` | `0.7.1` |
| `@graphql-markdown/diff` | `1.1.14` |
| `@graphql-markdown/helpers` | `1.0.13` |
| `@graphql-markdown/logger` | `1.0.6` |

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.33.0...1.34.0






[Changes][1.34.0]


<a id="1.33.0"></a>
# [1.33.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.33.0) - 2026-03-06

🌻 Your GraphQL docs are getting better with a 1st class support for [namespaced operations](https://graphql-markdown.dev/docs/advanced/namespaced-operations) and improved section permalink anchors.

## What's New

- Nested operation namespaces are now supported, allowing operation trees to be rendered with dotted namespaces and structured output ([#2717](https://github.com/graphql-markdown/graphql-markdown/issues/2717)).

- Section links can now use predefined header IDs through [`docOptions.sectionHeaderId`](https://graphql-markdown.dev/docs/settings#docoptions) (enabled by default), with CLI opt-out via `noSectionId` ([#2713](https://github.com/graphql-markdown/graphql-markdown/issues/2713)).

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.32.1...1.33.0

[Changes][1.33.0]


<a id="1.32.1"></a>
# [1.32.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.32.1) - 2026-02-03

🐛 This release fixes broken packages from [1.32.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.32.0) due to issues with introducing `bun` in the development flow.

[Changes][1.32.1]


<a id="1.32.0"></a>
# [1.32.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.32.0) - 2026-02-03

Introducing **Printer Hooks**, giving you full control over the generated code and documentation output!

### What's New

New lifecycle hooks allow you to intercept and modify the printer output:

- `beforePrintCodeHook` / `afterPrintCodeHook` - Customize code block generation
- `beforePrintTypeHook` / `afterPrintTypeHook` - Customize type documentation generation

### Usage Example

```js title="custom-mdx.cjs"
const DocusaurusMDX = require("@graphql-markdown/docusaurus/mdx");

const afterPrintCodeHook = async (event) => {
  // Add response type information after operations
  event.output = `${event.output}\n\n<!-- Custom content -->`;
};

module.exports = {
  ...DocusaurusMDX,  // Keep all default formatters
  afterPrintCodeHook, // Add your custom hook
};
```

See the [Hooks Recipes](https://graphql-markdown.dev/docs/advanced/hook-recipes) documentation for detailed examples including how to display response types for operations.

### Other Changes

- 🐛 Fixed missing MDX import declaration in generated files when using custom `mdxParser`
- 📝 Updated documentation for hooks and framework integration
- ♻️ Moved to more event-driven architecture for better extensibility

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.31.0...1.32.0

[Changes][1.32.0]


<a id="1.31.2"></a>
# [1.31.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.31.2) - 2026-02-03

🐛 This release fixes broken packages from 1.31.0

[Changes][1.31.2]


<a id="1.31.0"></a>
# [1.31.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.31.0) - 2026-01-31

## 🎯 New Feature: Custom Category Sorting

We're excited to introduce the `categorySort` option, giving you full control over how your GraphQL documentation categories are organized in the sidebar!

### What's New

The new `categorySort` option allows you to define custom ordering for auto-generated documentation categories. Choose between:

- `"natural"` - Alphabetical sorting of categories
- Custom compare function: define your own sorting logic (similar to `Array.sort()`)

**Bonus:** When `categorySort` is enabled, folder names are automatically prefixed with zero-padded order numbers (e.g., `01-objects`, `02-queries`, `03-mutations`), ensuring consistent ordering across your file explorer, IDE, and documentation sidebar.

### Usage Examples

#### Simple Alphabetical Sorting

```js title="docusaurus.config.js"
plugins: [
  [
    "@graphql-markdown/docusaurus",
    {
      schema: "./schema.graphql",
      rootPath: "./docs",
      baseURL: "api",
      // highlight-start
      docOptions: {
        categorySort: "natural", // Alphabetical sorting with auto-prefixing
      },
      // highlight-end
    },
  ],
];
```

**Result:** Categories are sorted alphabetically and folders are prefixed:
```
docs/api/
├── 01-objects/
├── 02-enums/
├── 03-queries/
└── 04-mutations/
```

#### Custom Sort Function

Define your own category ordering logic:

```js title="docusaurus.config.js"
plugins: [
  [
    "@graphql-markdown/docusaurus",
    {
      schema: "./schema.graphql",
      rootPath: "./docs",
      baseURL: "api",
      // highlight-start
      docOptions: {
        categorySort: (a, b) => {
          // Custom order: queries first, then mutations, then everything else alphabetically
          const order = { queries: 1, mutations: 2 };
          const aOrder = order[a.toLowerCase()] || 999;
          const bOrder = order[b.toLowerCase()] || 999;
          
          if (aOrder !== bOrder) {
            return aOrder - bOrder;
          }
          return a.localeCompare(b); // Alphabetical for others
        },
      },
      // highlight-end
    },
  ],
];
```

**Result:** Custom-ordered categories with auto-prefixes:
```
docs/api/
├── 01-queries/
├── 02-mutations/
├── 03-enums/
└── 04-objects/
```

#### Works with Group-by-Directive

The `categorySort` option integrates seamlessly with the `groupByDirective` feature:

```js title="docusaurus.config.js"
plugins: [
  [
    "@graphql-markdown/docusaurus",
    {
      schema: "./schema.graphql",
      rootPath: "./docs",
      baseURL: "api",
      // highlight-start
      groupByDirective: {
        directive: "doc",
        field: "category",
        fallback: "Common",
      },
      docOptions: {
        categorySort: "natural", // Sort custom groups alphabetically
      },
      // highlight-end
    },
  ],
];
```

**Result:** Custom groups are sorted and prefixed:
```
docs/api/
├── 01-authentication/
├── 02-common/
├── 03-payments/
└── 04-users/
```

### Why Use Category Sorting?

- **Better Organization**: Control exactly how your API documentation is organized
- **Consistent Experience**: Same ordering across sidebar, file explorer, and IDE
- **Flexible**: Use built-in alphabetical sorting or define custom logic
- **No Manual Work**: Auto-prefixing eliminates the need to manually name folders with numbers

### Documentation

For complete details and advanced use cases, see:
- [Settings: docOptions.categorySort](https://graphql-markdown.dev/docs/settings#docoptions)
- [Configuration Cheatsheet](https://graphql-markdown.dev/docs/configuration-cheatsheet)

---

## 🎣 Preview: Enhanced Hooks & Event System

We're excited to introduce the foundation of a more extensible GraphQL-Markdown! This release migrates to native Node.js events and lays the groundwork for **comprehensive hooks at every stage of the documentation generation lifecycle**.

### What's Here Now

- **Lifecycle Event Hooks**: Initial hooks for key generation stages (schema loading, rendering, index generation) using Node.js native `EventEmitter`
- **Type-Safe Events**: Full TypeScript definitions for safer custom implementations

### What's Coming Next

This is just the beginning! Future releases will expose **more hooks and events** throughout the entire documentation generation process:

- Pre/post hooks for **schema processing and validation**
- Events during **type discovery and categorization**
- Hooks for **frontmatter and metadata manipulation**
- Integration points for **custom renderers and formatters**
- Real-time **progress tracking and logging events**

Our goal is to give you complete control over the documentation generation lifecycle, enabling deep customization at every step.

### What You Can Do Today

The current hooks system allows you to:

- **Generate custom index files** for documentation categories
- **Append metadata** to rendered pages automatically

### Example

Create custom index.md files using the new hooks:

```js title="custom-mdx.mjs"
import { join } from "node:path";
import { ensureDir, saveFile, startCase } from "@graphql-markdown/utils";

/**
 * Hook executed before generating index metadata files
 */
const beforeGenerateIndexMetafileHook = async ({ dirPath, category }) => {
  const filePath = join(dirPath, "index.md");
  const label = startCase(category);
  const content = `---\ntitle: "${label}"\n---\n\n`;
  
  await ensureDir(dirPath);
  await saveFile(filePath, content);
};

export { beforeGenerateIndexMetafileHook };
```

Configure in your Docusaurus plugin:

```js title="docusaurus.config.js"
plugins: [
  [
    "@graphql-markdown/docusaurus",
    {
      schema: "./schema.graphql",
      mdxParser: "./custom-mdx.mjs", // Load your custom hooks
      // ... other options
    },
  ],
];
```

### Documentation

For complete hook recipes and API reference:
- [Hooks Recipes](https://graphql-markdown.dev/docs/advanced/hook-recipes)
- [Events API Documentation](https://graphql-markdown.dev/api/category/events)

---

## 📦 Package Versions

This release includes updates to the following packages:

- `@graphql-markdown/docusaurus@1.31.0`
- `@graphql-markdown/core@1.17.0`
- `@graphql-markdown/types@1.9.0`
- `@graphql-markdown/cli@0.5.0`
- `@graphql-markdown/printer-legacy@1.12.4`
- `@graphql-markdown/utils@1.9.1`

---

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.30.3...1.31.0

[Changes][1.31.0]


<a id="1.30.3"></a>
# [1.30.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.30.3) - 2025-08-27

🧼  Fix lost deep properties when merging object props from graphql-config with inline config, eg `docOptions.frontMatter`.

## What's Changed
* :bug: fix merging graphql-config with inline config by [@edno](https://github.com/edno) in [#2362](https://github.com/graphql-markdown/graphql-markdown/pull/2362)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.30.2...1.30.3

[Changes][1.30.3]


<a id="1.30.2"></a>
# [1.30.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.30.2) - 2025-08-27

🧹 This release cleans up few bugs:
- front matter entities declared in Docusaurus plugin config not propagated to generated MDX files ([#2341](https://github.com/graphql-markdown/graphql-markdown/issues/2341))
- GraphQL code formatting issue for operations using default values with input object fields ([#2356](https://github.com/graphql-markdown/graphql-markdown/pull/2356))

## What's Changed
* fix(deps): update graphql-tools monorepo by [@renovate](https://github.com/renovate)[bot] in [#2287](https://github.com/graphql-markdown/graphql-markdown/pull/2287)
* 📦 npm(deps): Bump @graphql-tools/load from 8.1.1 to 8.1.2 by [@dependabot](https://github.com/dependabot)[bot] in [#2300](https://github.com/graphql-markdown/graphql-markdown/pull/2300)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 8.0.21 to 8.0.22 by [@dependabot](https://github.com/dependabot)[bot] in [#2302](https://github.com/graphql-markdown/graphql-markdown/pull/2302)
* chore(deps): update dependency @graphql-tools/graphql-file-loader to v8.1.0 by [@renovate](https://github.com/renovate)[bot] in [#2353](https://github.com/graphql-markdown/graphql-markdown/pull/2353)
* :bug: fix issue with default values for object type fields by [@edno](https://github.com/edno) in [#2356](https://github.com/graphql-markdown/graphql-markdown/pull/2356)
* :bug: fix overwritten docOptions (Docusaurus plugin config) by [@edno](https://github.com/edno) in [#2357](https://github.com/graphql-markdown/graphql-markdown/pull/2357)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.30.1...1.30.2

[Changes][1.30.2]


<a id="1.30.1"></a>
# [1.30.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.30.1) - 2025-06-26

🧽 Remove the "magic" warning when passing `homepage:false` (introduced in the build code by the AI assistant on build & publish).

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.30.0...1.30.1

[Changes][1.30.1]


<a id="1.30.0"></a>
# [1.30.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.30.0) - 2025-06-25

🌟  This release improves prettier support config file and now uses MDX parser instead of Markdown, reported in [#2236](https://github.com/graphql-markdown/graphql-markdown/issues/2236) by [@PaulRBerg](https://github.com/PaulRBerg). 
It also comes with a new configuration option for `homepage` that can now be set to `false` to disable its generation, reported in [#2234](https://github.com/graphql-markdown/graphql-markdown/issues/2234) by [@PaulRBerg](https://github.com/PaulRBerg).

## What's Changed
* 🗒️  remove id: schema reference from homepage.md by [@edno](https://github.com/edno) in [#2245](https://github.com/graphql-markdown/graphql-markdown/pull/2245)
* :sparkles:  add support for disabling homepage by [@edno](https://github.com/edno) in [#2246](https://github.com/graphql-markdown/graphql-markdown/pull/2246)
* :bug:  fix prettier support for mdx with config by [@edno](https://github.com/edno) in [#2255](https://github.com/graphql-markdown/graphql-markdown/pull/2255)
* :test_tube:  fix utils.prettier tests by [@edno](https://github.com/edno) in [#2258](https://github.com/graphql-markdown/graphql-markdown/pull/2258)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.29.1...1.30.0

[Changes][1.30.0]


<a id="1.29.1"></a>
# [1.29.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.29.1) - 2025-06-15

🐛 This release adds better support of special characters (e.g. `_`) in entity names, fixing issues like [#2213](https://github.com/graphql-markdown/graphql-markdown/issues/2213) reported by [@PaulRBerg](https://github.com/PaulRBerg).

📄 The documentation has also got its share of fixes, thanks to [@PaulRBerg](https://github.com/PaulRBerg) reports.

## What's Changed
* :memo:  more doc update in [#2065](https://github.com/graphql-markdown/graphql-markdown/pull/2065)
* :bug:  fix mdx compilation error when underscore used with entity name in [#2215](https://github.com/graphql-markdown/graphql-markdown/pull/2215)
* :memo:  fix pretty param in config docs in [#2220](https://github.com/graphql-markdown/graphql-markdown/pull/2220)
* :memo:  fix incorrect use of customDirective in example in [#2221](https://github.com/graphql-markdown/graphql-markdown/pull/2221)
* :memo:  add troubleshooting info linked to [#2213](https://github.com/graphql-markdown/graphql-markdown/issues/2213) in [#2216](https://github.com/graphql-markdown/graphql-markdown/pull/2216)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.29.0...1.29.1

[Changes][1.29.1]


<a id="1.29.0"></a>
# [1.29.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.29.0) - 2025-03-21

✨  One step closer to a stable version of the `@graphql-markdown/cli` package. More Docusaurus specific MDX features have been moved from the base packages to `@graphql-markdown/docusaurus/mdx` 👾👾👾

Demos of [`@graphql-markdown/cli@0.3.0`](https://github.com/graphql-markdown/graphql-markdown/tree/main/packages/cli) with [other static documentation frameworks](https://graphql-markdown.dev/docs/advanced/integration-with-frameworks/):

| <img align="center" width="20" height="20" alt="GitHub" src="https://github.githubassets.com/assets/GitHub-Mark-ea2971cee799.png">[graphql-markdown/demo-astro-starlight](https://github.com/graphql-markdown/demo-astro-starlight) | <img align="center" width="20" height="20" alt="GitHub" src="https://github.githubassets.com/assets/GitHub-Mark-ea2971cee799.png">[graphql-markdown/demo-nextjs-fumadocs](https://github.com/graphql-markdown/demo-nextjs-fumadocs) |
| --- | --- |
| <p align="center">[Astro Starlight](https://starlight.astro.build/) with a [custom MDX formatting module](https://github.com/graphql-markdown/demo-astro-starlight/blob/main/src/modules/astro-mdx.cjs).</p> | <p align="center">[Next.js Fumadocs](https://fumadocs.vercel.app/) with a [custom MDX formatting module](https://github.com/graphql-markdown/demo-nextjs-fumadocs/blob/main/lib/fumadoc-mdx.cjs).</p> |
| ![Screenshot 2025-03-22 at 14 13 06](https://github.com/user-attachments/assets/bffd0292-6192-44aa-a3ed-41a908191310) | ![Screenshot 2025-03-22 at 14 10 57](https://github.com/user-attachments/assets/71dd7fbe-894d-48ad-a469-5c2d183e145b) |


## What's Changed
* ✨ extract more docusaurus specifics by [@edno](https://github.com/edno) in [#2035](https://github.com/graphql-markdown/graphql-markdown/pull/2035)
* :bug:  fix badge classname linked to docusaurus css by [@edno](https://github.com/edno) in [#2038](https://github.com/graphql-markdown/graphql-markdown/pull/2038)
* 🐛 fix docusaurus category file not exposed by [@edno](https://github.com/edno) in [#2039](https://github.com/graphql-markdown/graphql-markdown/pull/2039)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.28.0...1.29.0

[Changes][1.29.0]


<a id="1.28.0"></a>
# [1.28.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.28.0) - 2025-03-16

✨ The framework independent package `cli` is slowly maturing. It is now the backbone of the `docusaurus` package.
From now, it should be possible to create customized MDX formatter for Next.js, Gatsby, Astro... using the undocumented [setting `mdxParser`](https://graphql-markdown.dev/docs/settings/#mdxparser). For more information and examples, see the [`docusaurus` package's source code](https://github.com/graphql-markdown/graphql-markdown/tree/main/packages/docusaurus/src).

🔧  This release also comes with a tiny [new CLI flag `--config`](https://graphql-markdown.dev/docs/settings#--config) that will print the processed configuration into a JSON format. This can be handy while debugging some of the customization, especially when mixing CLI and GraphQL Config settings.

## What's Changed
* 📦 fix(deps): update graphql-tools monorepo by [@renovate](https://github.com/renovate) in [#1976](https://github.com/graphql-markdown/graphql-markdown/pull/1976)
* :sparkle:  docusaurus plugin extends cli package by [@edno](https://github.com/edno) in [#1982](https://github.com/graphql-markdown/graphql-markdown/pull/1982)
* 📦 fix(deps): update graphql-tools monorepo by [@renovate](https://github.com/renovate) in [#1989](https://github.com/graphql-markdown/graphql-markdown/pull/1989)
* 📄 Fix showcase Saleor typo by [@krzysztofzuraw](https://github.com/krzysztofzuraw) in [#1991](https://github.com/graphql-markdown/graphql-markdown/pull/1991)
* 📦 fix(deps): update graphql-tools monorepo by [@renovate](https://github.com/renovate) in [#1999](https://github.com/graphql-markdown/graphql-markdown/pull/1999)
* ✨ isolate mdx by [@edno](https://github.com/edno) in [#2000](https://github.com/graphql-markdown/graphql-markdown/pull/2000)
* 📦 fix(deps): update graphql-tools monorepo by [@renovate](https://github.com/renovate) in [#2012](https://github.com/graphql-markdown/graphql-markdown/pull/2012)
* 📦 fix(deps): update graphql-tools monorepo by [@renovate](https://github.com/renovate) in [#2014](https://github.com/graphql-markdown/graphql-markdown/pull/2014)
* :sparkles:  add cli support for external mdx package by [@edno](https://github.com/edno) in [#2017](https://github.com/graphql-markdown/graphql-markdown/pull/2017)
* :construction_worker:  fix packages api docs generation by [@edno](https://github.com/edno) in [#2021](https://github.com/graphql-markdown/graphql-markdown/pull/2021)
* :wrench:  fix api doc generation issue by [@edno](https://github.com/edno) in [#2025](https://github.com/graphql-markdown/graphql-markdown/pull/2025)
* 🐛  fix docusaurus mdx external module by [@edno](https://github.com/edno) in [#2023](https://github.com/graphql-markdown/graphql-markdown/pull/2023)

## New Contributors
* [@krzysztofzuraw](https://github.com/krzysztofzuraw) made their first contribution in [#1991](https://github.com/graphql-markdown/graphql-markdown/pull/1991)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.27.0...1.28.8

[Changes][1.28.0]


<a id="1.27.0"></a>
# [1.27.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.27.0) - 2025-02-16

🚀 This release introduces a **new NodeJS command line package** `@graphql-markdown/cli` allowing generation of Markdown files without Docusaurus dependencies.
This is still an early release and it is not yet documented, but you can experiment with it and [give your feedback](https://github.com/graphql-markdown/graphql-markdown/issues) on this new package when used with other static site generators - note that you'll need MDX support.

1. Install `npm install @graphql-markdown/cli`
2. Usage `npx gqlmd graphql-to-doc`

ℹ️  The `cli` package works similarly to the Docusaurus plugin, but it relies on a [GraphQL config file](https://the-guild.dev/graphql/config/docs/user/usage) for the settings. You can find examples of settings in the [test folder of the package](https://github.com/graphql-markdown/graphql-markdown/tree/main/packages/cli/tests/__data__).

**⚠️  BREAKING CHANGES** - All previously deprecated settings have been removed:
- `docOptions.pagination` | `--noPagination` (deprecated in [release 1.22.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.22.0))
- `docOptions.toc` | `--noToc` (deprecated in [release 1.22.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.22.0))
- `printTypeOptions.useApiGroup` | `--noApiGroup` (deprecated in [release 1.26.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.26.0))

## What's Changed
* ✨ generic cli package by [@edno](https://github.com/edno) in [#1959](https://github.com/graphql-markdown/graphql-markdown/pull/1959)
* :sparkles:  move docusaurus\utils from printer to docusaurus plugin by [@edno](https://github.com/edno) in [#1962](https://github.com/graphql-markdown/graphql-markdown/pull/1962)
* :sparkles:  remove deprecated settings by [@edno](https://github.com/edno) in [#1964](https://github.com/graphql-markdown/graphql-markdown/pull/1964)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.26.4...1.27.0

[Changes][1.27.0]


<a id="1.26.4"></a>
# [1.26.4](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.26.4) - 2024-12-22

🐛 This release adds fixes for [`printTypeOptions`](https://graphql-markdown.dev/docs/settings#printtypeoptions) parameters `hierarchy` and `exampleSection`.

## What's Changed
* ♻️ remove circular dependencies in [#1820](https://github.com/graphql-markdown/graphql-markdown/issues/1820)
* :bug:  fix error when hierarchy is defined in CLI but validation failed against default value in [#1884](https://github.com/graphql-markdown/graphql-markdown/issues/1884)
* 🐛 fix error with example option when a schema contains recursive types in [#1887](https://github.com/graphql-markdown/graphql-markdown/issues/1887), reported by [@TurkeyMcGuyver](https://github.com/TurkeyMcGuyver) in [#1883](https://github.com/graphql-markdown/graphql-markdown/issues/1883) 

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.26.3...1.26.4

[Changes][1.26.4]


<a id="1.26.3"></a>
# [1.26.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.26.3) - 2024-11-14

🐛 This releases fixes graphql-markdown logs not being reported with Docusaurus 3.

## What's Changed

* :bug:  fix dynamic import for logger packages by [@edno](https://github.com/edno) in [#1802](https://github.com/graphql-markdown/graphql-markdown/pull/1802)
* 📦 fix(deps): update graphql-tools monorepo by [@renovate](https://github.com/renovate) in [#1801](https://github.com/graphql-markdown/graphql-markdown/pull/1801)
* 📦 fix(deps): update dependency @graphql-inspector/core to v6.2.0 by [@renovate](https://github.com/renovate) in [#1799](https://github.com/graphql-markdown/graphql-markdown/pull/1799)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.26.2...1.26.3

[Changes][1.26.3]


<a id="1.26.2"></a>
# [1.26.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.26.2) - 2024-09-06

🐛  This release fixes `[ERROR] Error: Cannot find module '@graphql-markdown/printer-legacy'.`, a missing package reported by [@mderriey](https://github.com/mderriey) in [#1691](https://github.com/graphql-markdown/graphql-markdown/issues/1691).

## What's Changed
* :bug:  fix missing dependency printer-legacy by [@edno](https://github.com/edno) in [#1692](https://github.com/graphql-markdown/graphql-markdown/pull/1692)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.26.0...1.26.2

[Changes][1.26.2]


<a id="1.26.0"></a>
# [1.26.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.26.0) - 2024-08-14

**💥  MISSING DEPENDENCY ([#1691](https://github.com/graphql-markdown/graphql-markdown/issues/1691)) FIXED IN RELEASE `1.26.2` 💥** 

---

:sparkle: You can now generate the documentation using a flat files structure (single folder),  provided by the option `printTypeOptions.hierarchy`. The option also deprecates the option `printTypeOptions.useApiGroup` (more information in the [documentation](https://graphql-markdown.dev/docs/settings#printtypeoptions)).

<img width="1049" alt="Screenshot 2024-08-03 at 12 17 47" src="https://github.com/user-attachments/assets/b2d41d8b-efca-4e2d-8ac7-d685c26d7b4c">

:magic_wand: With the option `printTypeOptions.hierarchy`, you can also now rename the top categories when using `api` hierarchy (more information in the [documentation](https://graphql-markdown.dev/docs/settings#printtypeoptions)).

⚠️ **BREAKING CHANGE** -  When using `api` hierarchy, the top categories are now `Operations` and `Types` instead of `Api` and `Types`. The option `printTypeOptions.hierarchy` allows backward compatibility (more information in the [documentation](https://graphql-markdown.dev/docs/settings#printtypeoptions)).

🐣  This release also introduces the `force` parameter that ensures the target folder is empty before generating the documentation (more information in the [documentation](https://graphql-markdown.dev/docs/settings#force)).

## What's Changed
* 📝 add warning upgrade 1.3.0 in docs by [@edno](https://github.com/edno) in [#1602](https://github.com/graphql-markdown/graphql-markdown/pull/1602)
* ✨ add parameter to force empty output folder by [@edno](https://github.com/edno) in [#1608](https://github.com/graphql-markdown/graphql-markdown/pull/1608)
* ✨ add support for custom useApiGroup groups name by [@edno](https://github.com/edno) in [#1609](https://github.com/graphql-markdown/graphql-markdown/pull/1609)
* :recycle:  replace deprecated fs.rmdir by fs.rm by [@edno](https://github.com/edno) in [#1610](https://github.com/graphql-markdown/graphql-markdown/pull/1610)
* ✨ support flat files structure by [@edno](https://github.com/edno) in [#1622](https://github.com/graphql-markdown/graphql-markdown/pull/1622)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.25.0...1.26.0

[Changes][1.26.0]


<a id="1.25.0"></a>
# [1.25.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.25.0) - 2024-07-26

:warning: **BREAKING CHANGE** - This release removes `sidebars` files generation. The sidebars now rely on the Docusaurus [default sidebar](https://docusaurus.io/docs/sidebar#default-sidebar) behavior.

## What's Changed
* ✨ remove sidebar file generation by [@edno](https://github.com/edno) in [#1596](https://github.com/graphql-markdown/graphql-markdown/pull/1596)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.4...1.25.0

[Changes][1.25.0]


<a id="1.24.4"></a>
# [1.24.4](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.24.4) - 2024-07-20

:bug: Generated links now follow Docusaurus [recommended practices](https://docusaurus.io/docs/versioning#link-docs-by-file-paths) to link docs by file path. This fix adds the `.mdx` extension to generated links in Markdown files. 

:rabbit: _A CodeSandox demo using Docusaurus versioning is available here: https://codesandbox.io/p/devbox/determined-spence-mrpnmp_ 

## What's Changed
* ✨ support relative paths by [@edno](https://github.com/edno) in [#1583](https://github.com/graphql-markdown/graphql-markdown/pull/1583)
* :technologist:  fix snyk reports by [@edno](https://github.com/edno) in [#1585](https://github.com/graphql-markdown/graphql-markdown/pull/1585)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.3...1.24.4

[Changes][1.24.4]


<a id="1.24.3"></a>
# [1.24.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.24.3) - 2024-07-18

:bug: This release removes the use of block quotes for type description, fixing issues like [#1535](https://github.com/graphql-markdown/graphql-markdown/issues/1535)

## What's Changed
* :bug:  remove blockquotes by [@edno](https://github.com/edno) in [#1572](https://github.com/graphql-markdown/graphql-markdown/pull/1572)



**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.2...1.24.3

[Changes][1.24.3]


<a id="1.24.2"></a>
# [1.24.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.24.2) - 2024-06-23

🔧 Technical maintenance release for dependencies upgrades.

⚠️ This version removes compatibility with the `graphql` package version below **16** (see issue https://github.com/graphql-markdown/graphql-markdown/issues/1458).

## What's Changed
* :package:  restrict graphql version to 16 and fix peer deps declarations in [#1525](https://github.com/graphql-markdown/graphql-markdown/pull/1525)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.1...1.24.2

[Changes][1.24.2]


<a id="1.24.1"></a>
# [1.24.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.24.1) - 2024-04-19

## What's Changed
* 🐛 fix mdx special chars escaped in code section ([#1382](https://github.com/graphql-markdown/graphql-markdown/pull/1382))
* 🐛 add missing support for non printable type in examples ([#1419](https://github.com/graphql-markdown/graphql-markdown/pull/1419)) reported by [@Dodoboulistick](https://github.com/Dodoboulistick) in [#1417](https://github.com/graphql-markdown/graphql-markdown/issues/1417)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.0...1.24.1

[Changes][1.24.1]


<a id="1.24.0"></a>
# [1.24.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.24.0) - 2024-02-19

:robot:  A new feature [`printTypeOptions.exampleSection`](https://graphql-markdown.github.io/docs/settings#printtypeoptions) adds supports for examples using schema directives.
The feature allows inheritance of examples, so once a scalar is set with an example all types using this scalar will share the example. And, of course, you can override those examples. You can also use a custom directive and custom parser. 
More details in the [documentation](https://graphql-markdown.github.io/docs/advanced/examples).

| Object | Operation |
|---|---|
|![Screenshot from 2024-02-19 18-38-20](https://github.com/graphql-markdown/graphql-markdown/assets/324670/3039b891-33da-4817-863d-305071f20c12)|![Screenshot from 2024-02-19 18-38-37](https://github.com/graphql-markdown/graphql-markdown/assets/324670/c21e17cc-822f-4fcb-b226-2829c86d70c9)|

The screenshots come from the [_Group by_ demo](https://graphql-markdown.github.io/examples/group-by) with the feature enabled.

## What's Changed

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.23.0...1.24.0

[Changes][1.24.0]


<a id="1.23.0"></a>
# [1.23.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.23.0) - 2024-02-10

:sparkle: Executable types (operations and related directives) and system types (entity types) have now separate sections. 
The behaviour can be disabled by setting the option `printTypeOptions.useApiGroup`  to `false` or using the cli flag `--noApiGroup` (see [documentation](https://graphql-markdown.github.io/docs/settings#printtypeoptions)).

![Screenshot from 2024-02-10 16-37-28](https://github.com/graphql-markdown/graphql-markdown/assets/324670/d339e140-4738-4df6-8631-d1e1d4fe9954)

The online examples have been updated with [one using the new sections](https://graphql-markdown.github.io/examples/default) and [one with the option disabled](https://graphql-markdown.github.io/examples/group-by). Note that the examples have some [custom CSS](https://github.com/graphql-markdown/graphql-markdown/blob/1.23.0/website/src/css/custom.css#L109-L113) that is not part of the default package.

## What's changed

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.22.0...1.23.0

[Changes][1.23.0]


<a id="1.22.0"></a>
# [1.22.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.22.0) - 2023-12-27

🧑‍🔧 A new setting `docOptions.frontMatter` makes it easier to generate pages with Docusaurus settings. Using this setting you can pass any [front matter setting](https://docusaurus.io/docs/api/plugins/@docusaurus/plugin-content-docs#markdown-front-matter) to the generator.

Example for the Docusaurus `draft` setting:
```js
plugins: [
    [
      "@graphql-markdown/docusaurus",
       {
        schema: "./schema/swapi.graphql",
        docOptions: {
          frontMatter: {
            draft: true, // set draft for generated pages
          },
        },
      },
    ],
  ],
```

**[DEPRECATED]** This option deprecates the options `docOptions.pagination` and `docOptions.toc` (more details in the [documentation](https://graphql-markdown.github.io/docs/settings#docoptions)).

## What's Changed


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.21.3...1.22.0

[Changes][1.22.0]


<a id="1.21.3"></a>
# [1.21.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.21.3) - 2023-11-24

🐛  Fix the incorrect build for [1.21.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.21.2) that was missing the changes for [#1101](https://github.com/graphql-markdown/graphql-markdown/issues/1101).

## What's Changed
### @graphql-markdown/docusaurus@1.21.3
- 📦 bump dependency @graphql-markdown/core to 1.7.3
- 📦 bump dependency @graphql-markdown/printer-legacy to 1.5.3

### @graphql-markdown/core@1.7.3
- 📦 bump peer dependency @graphql-markdown/printer-legacy to 1.5.3

### @graphql-markdown/printer-legacy@1.5.3
- ✨ rebuild package

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.21.2...1.21.3

[Changes][1.21.3]


<a id="1.21.2"></a>
# [1.21.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.21.2) - 2023-11-22

:magic_wand:   Improve compatibility with Docusaurus 3 by using the new [admonition format](https://docusaurus.io/docs/markdown-features/admonitions) for the `deprecated` admonition (see [#1096](https://github.com/graphql-markdown/graphql-markdown/issues/1096)).

| Docusaurus 2 | Docusaurus 3 |
|---|---|
|<code>:::caution DEPRECATED</code>|<code>:::warning[DEPRECATED]</code>|

## What's Changed

### @graphql-markdown/docusaurus@1.21.2
* :package: bump dependency @graphql-markdown/core to 1.7.2 [#1103](https://github.com/graphql-markdown/graphql-markdown/issues/1103) 
* :package: bump dependency @graphql-markdown/printer-legacy to 1.5.2 [#1103](https://github.com/graphql-markdown/graphql-markdown/issues/1103) 

### @graphql-markdown/core@1.7.2
* :package: bump peer dependency @graphql-markdown/printer-legacy to 1.5.2 [#1103](https://github.com/graphql-markdown/graphql-markdown/issues/1103) 

### @graphql-markdown/printer-legacy@1.5.2
* :sparkles:  (feat) replace caution admonition by warning for docusaurus v3 by [@edno](https://github.com/edno) in [#1101](https://github.com/graphql-markdown/graphql-markdown/pull/1101)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.21.1...1.21.2

[Changes][1.21.2]


<a id="1.21.1"></a>
# [1.21.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.21.1) - 2023-11-05

:rocket:  Fix **compatibility with Docusaurus 3**, since it comes with MDX v3 that is stricter than the version used by Docusaurus 2. :rocket: 

_The compatibility with Docusaurus 2 is maintained, and there is no plan to drop it._

## What's Changed

### @graphql-markdown/docusaurus@1.21.1
* :package: bump dependency @graphql-markdown/core to 1.7.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)
* :package: bump dependency @graphql-markdown/printer-legacy to 1.5.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)

### @graphql-markdown/core@1.7.1
* :package: bump dependency @graphql-markdown/graphql to 1.0.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)
* :package: bump dependency @graphql-markdown/utils to 1.6.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)
* :package: bump peer dependency @graphql-markdown/diff to 1.1.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)
* :package: bump peer dependency @graphql-markdown/helpers to 1.0.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)
* :package: bump peer dependency @graphql-markdown/printer-legacy to 1.5.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)
* :package: bump peer dependency graphql-config to 5.0.3 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)

### @graphql-markdown/helpers@1.0.1
* :package: bump dependency @graphql-markdown/graphql to 1.0.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)

### @graphql-markdown/graphql@1.0.1
* :package: bump dependency @graphql-markdown/utils to 1.6.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)

### @graphql-markdown/printer-legacy@1.5.1
* :bug: fix docusaurus v3 support by [@edno](https://github.com/edno) in [#1073](https://github.com/graphql-markdown/graphql-markdown/pull/1073)
* :package: bump dependency @graphql-markdown/graphql to 1.0.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)
* :package: bump dependency @graphql-markdown/utils to 1.6.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)

### @graphql-markdown/diff@1.1.1
* :package: bump dependency @graphql-markdown/graphql to 1.0.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)
* :package: bump dependency @graphql-markdown/utils to 1.6.1 [#1075](https://github.com/graphql-markdown/graphql-markdown/issues/1075)

### @graphql-markdown/utils@1.6.1
*  📝 update typedoc to fix compatibility with docusaurus v3 [#1072](https://github.com/graphql-markdown/graphql-markdown/issues/1072) 

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.21.0...1.21.1

[Changes][1.21.1]


<a id="1.21.0"></a>
# [1.21.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.21.0) - 2023-09-30

### 🚀  **BIG release** 🚀 

This is an exceptionally big release packed with a lot of changes, so read carefully the release notes before upgrading.

The main changes are under the hood as we migrated the codebase from Javascript to Typescript to simplify the coding experience but also to increase the code safety.

## ⚠️ Breaking changes
- Custom directive helpers have been moved to dedicated packages, see [docs](https://graphql-markdown.github.io/docs/advanced/custom-directive#helpers).

## ✨ New features
 - `onlyDocDirective` filters the schema entities to be rendered in the documentation. This is the counterpart of `skipDocDirective`, based on a request from [@brampurnot](https://github.com/brampurnot) in [#994](https://github.com/graphql-markdown/graphql-markdown/issues/994). See [documentation](https://graphql-markdown.github.io/docs/settings#onlydocdirective).
 - `metatags` adds HTML metadata to pages using [Docusaurus head metadata](https://docusaurus.io/docs/markdown-features/head-metadata), based on a request from [@akillkumar](https://github.com/akillkumar) in [#1015](https://github.com/graphql-markdown/graphql-markdown/issues/1015). See [documentation](https://graphql-markdown.github.io/docs/settings#metatags).
 - Helper `directiveDescriptor` now supports the `description` placeholder, where `description` is the default directive's description.

## 🛠️ Other changes
- Typing is available in a dedicated package `@graphql-markdown/types`.
- Modules helpers, graphql and logger have been extracted from `@graphql-markdown/utils` into dedicated packages.
- Logger has now a single method called log().
- TS API is getting documented, see [API](https://graphql-markdown.github.io/api/) in the docs.
- More and better tests.
- Upgrade dependencies version.



**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.4...1.21.0

[Changes][1.21.0]


<a id="1.20.4"></a>
# [1.20.4](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.20.4) - 2023-08-07

:technologist: Technical release to freeze the last JS changes before the migration of the code to TS.

## What's Changed

### @graphql-markdown/docusaurus@1.20.4
* :package: bump dependency @graphql-markdown/core to 1.6.4

### @graphql-markdown/core@1.6.4
* :bug: fix typo in generateDocFromSchema (no impact) by [@edno](https://github.com/edno) in [#917](https://github.com/graphql-markdown/graphql-markdown/pull/917)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.3...1.20.4

[Changes][1.20.4]


<a id="1.20.3"></a>
# [1.20.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.20.3) - 2023-07-19

:bug: Fix a CSS issue for type badges in *related type* sections (see option [`printTypeOptions.relatedTypeSection`](https://graphql-markdown.github.io/docs/settings#printtypeoptions)).

* **Before fix** :disappointed: 
  ![Screenshot 2023-07-19 at 14-22-28 Deleted GraphQL-Markdown](https://github.com/graphql-markdown/graphql-markdown/assets/324670/185015cc-a811-47ba-9564-69b65049d11f)

* **After fix** :grinning: 
  ![Screenshot 2023-07-19 at 14-30-46 Deleted GraphQL-Markdown](https://github.com/graphql-markdown/graphql-markdown/assets/324670/05a2d2ac-a6f4-4a8b-8bfd-15a0e19aab4e)

## What's Changed

### @graphql-markdown/docusaurus@1.20.3
* :package: bump dependency @graphql-markdown/core to 1.6.3
 * :package: bump dependency @graphql-markdown/printer-legacy to 1.4.3

### @graphql-markdown/core@1.6.3
* :package: bump peerDependency @graphql-markdown/printer-legacy to 1.4.3

### @graphql-markdown/printer-legacy@1.4.3
* :bug: fix badge css for relation of type sections by [@edno](https://github.com/edno) in [#908](https://github.com/graphql-markdown/graphql-markdown/pull/908)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.2...1.20.3

[Changes][1.20.3]


<a id="1.20.2"></a>
# [1.20.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.20.2) - 2023-07-07

:sparkles: New option `printTypeOptions.codeSection` and CLI flag `--noCode` for hiding the codeblock section, based on an initial request from [@ris314](https://github.com/ris314) in [#895](https://github.com/graphql-markdown/graphql-markdown/issues/895). See [documentation](https://graphql-markdown.github.io/docs/settings#printtypeoptions) for more information.

![Screenshot 2023-07-07 at 16-28-08 AddCourse GraphQL-Markdown](https://github.com/graphql-markdown/graphql-markdown/assets/324670/4a3ceb99-266d-4bd4-846b-65ba448f8077)


## What's Changed

### @graphql-markdown/docusaurus@1.20.2
* :sparkles:  add print option to hide code blocks by [@edno](https://github.com/edno) in [#897](https://github.com/graphql-markdown/graphql-markdown/pull/897)
* :package: bump dependency @graphql-markdown/core to 1.6.2
 * :package: bump dependency @graphql-markdown/printer-legacy to 1.4.2


### @graphql-markdown/core@1.6.2
* :sparkles:  add print option to hide code blocks by [@edno](https://github.com/edno) in [#897](https://github.com/graphql-markdown/graphql-markdown/pull/897)
* :package: bump peerDependency @graphql-markdown/printer-legacy to 1.4.2

### @graphql-markdown/printer-legacy@1.4.2
* :sparkles:  add print option to hide code blocks by [@edno](https://github.com/edno) in [#897](https://github.com/graphql-markdown/graphql-markdown/pull/897)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.1...1.20.2

[Changes][1.20.2]


<a id="1.20.1"></a>
# [1.20.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.20.1) - 2023-07-06

## What's Changed

:package: Update compatibility with `prettier v3` when using [`pretty`](https://graphql-markdown.github.io/docs/settings#pretty) setting. :magic_wand: 

### @graphql-markdown/docusaurus@1.20.1
* :package: bump dependency @graphql-markdown/core to 1.6.1
* :package: bump dependency @graphql-markdown/printer-legacy to 1.4.1

### @graphql-markdown/core@1.6.1
* :package: chore(deps): update dependency prettier to v3 by [@renovate](https://github.com/renovate) in [#892](https://github.com/graphql-markdown/graphql-markdown/pull/892)
* :package: bump dependency @graphql-markdown/utils to 1.5.1
* :package: bump peerDependency @graphql-markdown/diff to 1.0.14
* :package: bump peerDependency @graphql-markdown/printer-legacy to 1.4.1

### @graphql-markdown/utils@1.5.1
* :package: chore(deps): update dependency prettier to v3 by [@renovate](https://github.com/renovate) in [#892](https://github.com/graphql-markdown/graphql-markdown/pull/892)

### @graphql-markdown/printer-legacy@1.4.1
* :package: bump dependency @graphql-markdown/utils to 1.5.1

### @graphql-markdown/diff@1.0.14
* :package: bump dependency @graphql-markdown/utils to 1.5.1


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.0...1.20.1

[Changes][1.20.1]


<a id="1.20.0"></a>
# [1.20.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.20.0) - 2023-07-01

:sparkles: [GraphQL Config](https://the-guild.dev/graphql/config) is now supported, see the [documentation](https://graphql-markdown.github.io/docs/configuration#graphql-config) for more information and limitations :rocket: 


> *This is the default set up when creating a new site using the [template](https://github.com/graphql-markdown/template).*


First install the package `graphql-config`, then you are ready to go.

```bash
npm install graphql-config
```

Example `.graphqlrc`:

```yaml
schema: "https://graphql.anilist.co/"
extensions:
  graphql-markdown:
    linkRoot: "/examples/default"
    baseURL: "."
    homepage: "data/anilist.md"
    loaders:
      UrlLoader:
        module: "@graphql-tools/url-loader"
        options: 
          method: "POST"
    printTypeOptions:
      deprecated: "group"
    docOptions:
      pagination: false
      toc: false
```

## What's Changed

### @graphql-markdown/docusaurus@1.20.0
* :technologist:  force loading  @docusaurus/logger on module init by [@edno](https://github.com/edno) in [#886](https://github.com/graphql-markdown/graphql-markdown/pull/886)
* :sparkles:  add graphql-config projects support by [@edno](https://github.com/edno) in [#888](https://github.com/graphql-markdown/graphql-markdown/pull/888)
* :package:  bump dependency @graphql-markdown/core to 1.6.0

### @graphql-markdown/core@1.6.0
* :sparkles:  add support for graphql-config ([#828](https://github.com/graphql-markdown/graphql-markdown/issues/828)) by [@edno](https://github.com/edno) in [#885](https://github.com/graphql-markdown/graphql-markdown/pull/885)
* :sparkles:  add graphql-config projects support by [@edno](https://github.com/edno) in [#888](https://github.com/graphql-markdown/graphql-markdown/pull/888)
* :sparkles:  support schema options in graphql-config by [@edno](https://github.com/edno) in [#889](https://github.com/graphql-markdown/graphql-markdown/pull/889)
*  :package:  bump peerDependency @graphql-markdown/diff to 1.0.13

### @graphql-markdown/diff@1.0.13

* :package: fix(deps): update dependency @graphql-inspector/core to v4.2.2 by [@renovate](https://github.com/renovate) in [#880](https://github.com/graphql-markdown/graphql-markdown/pull/880)
* :package: fix(deps): update dependency @graphql-inspector/core to v5 by [@renovate](https://github.com/renovate) in [#881](https://github.com/graphql-markdown/graphql-markdown/pull/881)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.19.0...1.20.0

[Changes][1.20.0]


<a id="1.19.0"></a>
# [1.19.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.19.0) - 2023-06-03

> :warning: *This release introduces minor breaking changes, see section breaking changes.*

---

:label: Building upon `customDirective` released in 1.18.0, we added a new option `tag` that allows one to display custom badges (tags) in the documentation pages. 

The feature is an extension of the `customDirective` by using the already available directive processing. It works the same way as `descriptor`, and it also comes with an helper `directiveTag`... more details in the [documentation](https://graphql-markdown.github.io/docs/advanced/custom-directive).

```js
  customDirective: {
    beta: {
      tag: (directive) => ({
        text: directive?.name.toUpperCase(),
        classname: "badge--danger",
      }),
    },
```


![Screenshot from 2023-06-03 11-27-49](https://github.com/graphql-markdown/graphql-markdown/assets/324670/985f3868-ac9f-4fdf-8069-43a68c344718)

![Screenshot from 2023-06-03 11-28-21](https://github.com/graphql-markdown/graphql-markdown/assets/324670/c245d30c-e1d8-403f-bcaa-fa1323e6f565)

## Breaking changes

* Since tags have now a dedicated handler, the directives declared in `customDirective` for **`descriptor` won't display a badge**. A helper `helper.directiveTag` is provided for backward compatibility. 
  Users who want to keep the previous behavior just need to declare `tag: helper.directiveTag` for each directive declared.

  ```js
  const { helper } = require("@graphql-markdown/utils");

  //---//
    auth: {
        descriptor: (directive, type) =>
          helper.directiveDescriptor(
            directive,
            type,
            "This requires the current user to be in `${requires}` role.",
          ),
        tag: helper.directiveTag,
      },
  ```

* The **deprecated "warning badge" has been changed into an admonition** for a clearer UI.

  ![Screenshot from 2023-06-03 08-22-06](https://github.com/graphql-markdown/graphql-markdown/assets/324670/13f62166-8765-4816-8e79-000615035e6f)

* Last change is the **change of position of the custom directive descriptions** that are now *after* the type description instead of before.

  ![Screenshot from 2023-06-03 11-25-14](https://github.com/graphql-markdown/graphql-markdown/assets/324670/d30059b5-3a57-4f99-9d44-185591afedf1)

## What's Changed

### @graphql-markdown/docusaurus@1.19.0
* :package: bump dependency @graphql-markdown/core from 1.4.2 to 1.5.0
* :package: bump dependency @graphql-markdown/printer-legacy from 1.3.1 to 1.3.2
* :sparkles:  add custom logger support by [@edno](https://github.com/edno) in [#869](https://github.com/graphql-markdown/graphql-markdown/pull/869)

### @graphql-markdown/core@1.5.0
* :package: bump dependency @graphql-markdown/utils from 1.4.1 to 1.5.0
* :package: bump peerDependency @graphql-markdown/printer-legacy from 1.3.2 to 1.4.0
* :package: bump peerDependency @graphql-markdown/diff from 1.0.11 to 1.0.12
* :sparkles: custom tags for types by [@edno](https://github.com/edno) in [#863](https://github.com/graphql-markdown/graphql-markdown/pull/863)
* :sparkles:  add custom logger support by [@edno](https://github.com/edno) in [#869](https://github.com/graphql-markdown/graphql-markdown/pull/869)

### @graphql-markdown/printer-legacy@1.4.0
* :package: bump dependency @graphql-markdown/utils from 1.4.1 to 1.5.0
* :sparkles: custom tags for types by [@edno](https://github.com/edno) in [#863](https://github.com/graphql-markdown/graphql-markdown/pull/863)

### @graphql-markdown/diff@1.0.12
* :package: bump dependency @graphql-markdown/utils from 1.4.0 to 1.4.1

### @graphql-markdown/utils@1.5.0
* :sparkles: custom tags for types by [@edno](https://github.com/edno) in [#863](https://github.com/graphql-markdown/graphql-markdown/pull/863)
* :sparkles:  add custom logger support by [@edno](https://github.com/edno) in [#869](https://github.com/graphql-markdown/graphql-markdown/pull/869)

[Changes][1.19.0]


<a id="1.18.2"></a>
# [1.18.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.18.2) - 2023-06-01


:sparkle:  Add wildcard `*` support for **`customDirective`**, more details in the [documentation](https://graphql-markdown.github.io/docs/advanced/custom-directive).

## What's Changed

### @graphql-markdown/docusaurus@1.18.2
* :package: bump dependency @graphql-markdown/core from 1.4.1 to 1.4.2
* :package: bump dependency @graphql-markdown/printer-legacy from 1.3.1 to 1.3.2

### @graphql-markdown/core@1.4.2
* :package: bump dependency @graphql-markdown/utils from 1.4.0 to 1.4.1
* :package: bump peerDependency @graphql-markdown/printer-legacy from 1.3.1 to 1.3.2
* :package: bump peerDependency @graphql-markdown/diff from 1.0.10 to 1.0.11

### @graphql-markdown/printer-legacy@1.3.2
* :package: bump dependency @graphql-markdown/utils from 1.4.0 to 1.4.1

### @graphql-markdown/diff@1.0.11
* :package: fix(deps): update graphql-tools monorepo to v8 (major) by [@renovate](https://github.com/renovate) in [#854](https://github.com/graphql-markdown/graphql-markdown/pull/854)
* :package: bump dependency @graphql-markdown/utils from 1.4.0 to 1.4.1

### @graphql-markdown/utils@1.4.1
* :package: fix(deps): update graphql-tools monorepo to v8 (major) by [@renovate](https://github.com/renovate) in [#854](https://github.com/graphql-markdown/graphql-markdown/pull/854)
* :sparkles:  add wildcard support to custom directive feature by [@edno](https://github.com/edno) in [#860](https://github.com/graphql-markdown/graphql-markdown/pull/860)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.18.1...1.18.2

[Changes][1.18.2]


<a id="1.18.1"></a>
# [1.18.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.18.1) - 2023-05-07

:bug: Fix missing code indentation for fields in some cases ([#850](https://github.com/graphql-markdown/graphql-markdown/issues/850)) by [@ljiang-ti](https://github.com/ljiang-ti) in [#851](https://github.com/graphql-markdown/graphql-markdown/issues/851).
## What's Changed

### @graphql-markdown/docusaurus@1.18.1
* :package: bump dependency @graphql-markdown/core from 1.4.0 to 1.4.1
* :package: bump dependency @graphql-markdown/printer-legacy from 1.3.0 to 1.3.1

### @graphql-markdown/core@1.4.1
* :package: bump peerDependency @graphql-markdown/printer-legacy from 1.3.0 to 1.3.1

### @graphql-markdown/printer-legacy@1.3.1
* :bug: Fix indentation level in code section by [@ljiang-ti](https://github.com/ljiang-ti) in [#851](https://github.com/graphql-markdown/graphql-markdown/pull/851)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.18.0...1.18.1

[Changes][1.18.1]


<a id="1.18.0"></a>
# [1.18.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.18.0) - 2023-05-05

:star_struck: A new really cool feature by [@ljiang-ti](https://github.com/ljiang-ti), [**`customDirective`**](https://graphql-markdown.github.io/docs/settings#customdirective) provides documentation of schema directives at type level. One can now choose to print a custom description for schema directives applying to a type or field. :sparkles: 

:point_right: ~_There is a [open discussion](https://github.com/graphql-markdown/graphql-markdown/issues/843) for this feature, and the possible improvements._~

```js {6-19}
plugins: [
  [
    "@graphql-markdown/docusaurus",
    {
      // ... other options
      customDirective: {
        auth: {
          descriptor: (directive, type) =>
            directiveDescriptor(
              directive,
              type,
              "This requires the current user to be in `${requires}` role.",
            ),
        },
        // ... other custom directive options
      },
    },
  ],
],
```

![Screenshot from 2023-05-05 10-21-14](https://user-images.githubusercontent.com/324670/236418483-81387261-72d2-4a7d-b8e0-1b0c8c1376d9.png)

If you want to see it live, the [`group-by` example documentation](https://graphql-markdown.github.io/examples/group-by) has been updated to showcase the feature.

You can find more examples and information regarding helpers to get you started in the [documentation](https://graphql-markdown.github.io/docs/advanced/custom-directive).

## What's Changed

### @graphql-markdown/docusaurus@1.18.0
* :sparkles: Support custom directives by [@ljiang-ti](https://github.com/ljiang-ti) in [#844](https://github.com/graphql-markdown/graphql-markdown/pull/844)
* :package: bump dependency @graphql-markdown/core from 1.3.0 to 1.4.0
* :package: bump dependency @graphql-markdown/printer-legacy from 1.2.3 to 1.3.0

### @graphql-markdown/core@1.4.0
* :technologist:  tidy up core package by [@edno](https://github.com/edno) in [#837](https://github.com/graphql-markdown/graphql-markdown/pull/837)
* :sparkles: Support custom directives by [@ljiang-ti](https://github.com/ljiang-ti) in [#844](https://github.com/graphql-markdown/graphql-markdown/pull/844)
* :package: bump dependency @graphql-markdown/utils from 1.3.0 to 1.4.0
* :package: bump peerDependency @graphql-markdown/printer-legacy from 1.2.3 to 1.3.0
* :package: bump peerDependency @graphql-markdown/diff from 1.0.9 to 1.0.10

### @graphql-markdown/printer-legacy@1.3.0
* :sparkles: Support custom directives by [@ljiang-ti](https://github.com/ljiang-ti) in [#844](https://github.com/graphql-markdown/graphql-markdown/pull/844)
* :package: bump dependency @graphql-markdown/utils from 1.3.0 to 1.4.0

### @graphql-markdown/utils@1.4.0
* :sparkles: Support custom directives by [@ljiang-ti](https://github.com/ljiang-ti) in [#844](https://github.com/graphql-markdown/graphql-markdown/pull/844)

### @graphql-markdown/diff@1.0.10
* 📦 npm(deps): Bump @graphql-inspector/core from 4.0.3 to 4.2.1 by [@dependabot](https://github.com/dependabot) in [#842](https://github.com/graphql-markdown/graphql-markdown/pull/842)
* :package: bump dependency @graphql-markdown/utils from 1.3.0 to 1.4.0


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.17.3...1.18.0

[Changes][1.18.0]


<a id="1.17.3"></a>
# [1.17.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.17.3) - 2023-04-20

Fix the issue when an operation and a type have the same name with the feature `groupByDirective`, reported in [#831](https://github.com/graphql-markdown/graphql-markdown/issues/831) :bug: 

## What's Changed

### @graphql-markdown/docusaurus@1.17.3
* :package: bump dependency @graphql-markdown/core from 1.2.2 to 1.3.0
* :package: bump dependency @graphql-markdown/printer-legacy from 1.2.2 to 1.2.3

### @graphql-markdown/core@1.3.0
* :bug: Support documentation categories by different root types by [@ljiang-ti](https://github.com/ljiang-ti) in [#833](https://github.com/graphql-markdown/graphql-markdown/pull/833)
* :recycle: move group functions to package utils by [@edno](https://github.com/edno) in [#835](https://github.com/graphql-markdown/graphql-markdown/pull/835)
* :package: bump dependency @graphql-markdown/utils from 1.2.1 to 1.3.0
* :package: bump peerDependency @graphql-markdown/printer-legacy from 1.2.2 to 1.2.3
* :package: bump peerDependency @graphql-markdown/diff from 1.0.8 to 1.0.9

### @graphql-markdown/printer-legacy@1.2.3
* :bug: Support documentation categories by different root types by [@ljiang-ti](https://github.com/ljiang-ti) in [#833](https://github.com/graphql-markdown/graphql-markdown/pull/833)
* :package: bump dependency @graphql-markdown/utils from 1.2.1 to 1.3.0

### @graphql-markdown/utils@1.3.0
* :recycle: move group functions to package utils by [@edno](https://github.com/edno) in [#835](https://github.com/graphql-markdown/graphql-markdown/pull/835)

### @graphql-markdown/diff@1.0.9
* :package: bump dependency @graphql-markdown/utils from 1.2.1 to 1.3.0

## New Contributors
* [@ljiang-ti](https://github.com/ljiang-ti) made their first contribution in [#833](https://github.com/graphql-markdown/graphql-markdown/pull/833)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.17.2...1.17.3

[Changes][1.17.3]


<a id="1.17.2"></a>
# [1.17.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.17.2) - 2023-04-17

Fix issue on schema loader options ([#815](https://github.com/graphql-markdown/graphql-markdown/issues/815)) by [@chmanie](https://github.com/chmanie) 🐛

## What's Changed

### @graphql-markdown/core@1.17.2

* 📦 Bump dependency @graphql-markdown/core from 1.2.1 to 1.2.2
* 📦 Bump peerDependency @graphql-markdown/printer-legacy from 1.2.1 to 1.2.2

### @graphql-markdown/core@1.2.2

* 📦 Bump dependency @graphql-markdown/utils from 1.2.0 to 1.2.1
* 📦 Bump peerDependency @graphql-markdown/printer-legacy from 1.2.1 to 1.2.2
* 📦 Bump peerDependency @graphql-markdown/diff from 1.0.7 to 1.0.8

### @graphql-markdown/printer-legacy@1.2.2

* 📦 Bump @graphql-markdown/utils from 1.2.0 to 1.2.1

### @graphql-markdown/diff@1.0.8

* 📦 npm(deps): Bump @graphql-inspector/core from 4.0.2 to 4.0.3 by [@dependabot](https://github.com/dependabot) in [#826](https://github.com/graphql-markdown/graphql-markdown/pull/826)
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.13 to 7.8.14 by [@dependabot](https://github.com/dependabot) in [#827](https://github.com/graphql-markdown/graphql-markdown/pull/827)
* 📦 Bump dependency @graphql-markdown/utils from 1.2.0 to 1.2.1

### @graphql-markdown/utils@1.2.1

* 📦 npm(deps): Bump @graphql-tools/load from 7.8.13 to 7.8.14 by [@dependabot](https://github.com/dependabot) in [#827](https://github.com/graphql-markdown/graphql-markdown/pull/827)
* :bug: Merge loaderOptions into loader object passed to graphql-tools by [@chmanie](https://github.com/chmanie) in [#814](https://github.com/graphql-markdown/graphql-markdown/pull/814)

## New Contributors
* [@chmanie](https://github.com/chmanie) made their first contribution in [#814](https://github.com/graphql-markdown/graphql-markdown/pull/814)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.17.1...1.17.2

[Changes][1.17.2]


<a id="1.17.1"></a>
# [1.17.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.17.1) - 2023-04-16

🐞  Fix some inconsistencies when handling `@deprecated` directive:
- `@deprecated` is now printed in code snippets for a better visibility
- `printDeprecated: "skip"` skips all deprecated types, including types in code snippets and metadata (fields, enum values)

## What's Changed

### @graphql-markdown/docusaurus@1.17.1
* 📦 bump dependency @graphql-markdown/core from 1.2.0 to 1.2.1
* 📦 bump dependency @graphql-markdown/printer-legacy from 1.2.0 to 1.2.1

### @graphql-markdown/core@1.2.1
* 📦 bump peerDependency @graphql-markdown/printer-legacy from 1.2.0 to 1.2.1

### @graphql-markdown/printer-legacy@1.2.1
* ✨ improve handling of deprecated directive by [@edno](https://github.com/edno) in [#824](https://github.com/graphql-markdown/graphql-markdown/pull/824)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.17.0...1.17.1

[Changes][1.17.1]


<a id="1.17.0"></a>
# [1.17.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.17.0) - 2023-04-02

## What's Changed

Lot of changes in this release 🚀 
 * :bug: fix multiline description formatting reported by [@patrys](https://github.com/patrys) in [#808](https://github.com/graphql-markdown/graphql-markdown/issues/808)
 * ✨ options `skipDocDirective` and `--skip` now support multiple values
 * 🔮  new options `printTypeOptions.deprecated` and `--deprecated` give more control over `deprecated` types, based on an initial request from [@patrys](https://github.com/patrys) in [#735](https://github.com/graphql-markdown/graphql-markdown/issues/735)
 
> The new option `printTypeOptions.deprecated` comes with several options (see [documentation](https://graphql-markdown.github.io/docs/settings#printtypeoptions)), and the most exciting of those allows `@deprecated` entities to be grouped together - and, it is customisable (see [documentation](https://graphql-markdown.github.io/docs/advanced/custom-deprecated-section)).

<img width="400" alt="custom-deprecated-section-5b7fd7a5deebdcddb64e68c8958f355a" src="https://user-images.githubusercontent.com/324670/229355935-263ce6cb-a7f7-4d13-a295-5661fcb23f83.png">


### @graphql-markdown/docusaurus@1.17.0
* ✨ option skipDocDirective supports multiple values by [@edno](https://github.com/edno) in [#810](https://github.com/graphql-markdown/graphql-markdown/pull/810)
* ✨ printTypeOptions by [@edno](https://github.com/edno) in [#806](https://github.com/graphql-markdown/graphql-markdown/pull/806)
* 📦 bump dependency @graphql-markdown/core from 1.1.7 to 1.2.0
* 📦 bump dependency @graphql-markdown/printer-legacy from 1.1.7 to 1.2.0

### @graphql-markdown/core@1.2.0
* ✨ option skipDocDirective supports multiple values by [@edno](https://github.com/edno) in [#810](https://github.com/graphql-markdown/graphql-markdown/pull/810)
* ✨ printTypeOptions group deprecated by [@edno](https://github.com/edno) in [#806](https://github.com/graphql-markdown/graphql-markdown/pull/806)
* :sparkles:  add printTypeOptions deprecated 'skip' by [@edno](https://github.com/edno) in [#811](https://github.com/graphql-markdown/graphql-markdown/pull/811)
* 📦 bump dependency @graphql-markdown/utils from 1.1.4 to 1.2.0
* 📦 bump peerDependency @graphql-markdown/printer-legacy from 1.1.7 to 1.2.0
* 📦 bump peerDependency @graphql-markdown/diff from 1.0.6 to 1.0.7

### @graphql-markdown/printer-legacy@1.2.0
* :bug:  fix multiline description formatting by [@edno](https://github.com/edno) in [#809](https://github.com/graphql-markdown/graphql-markdown/pull/809)
* ✨ option skipDocDirective supports multiple values by [@edno](https://github.com/edno) in [#810](https://github.com/graphql-markdown/graphql-markdown/pull/810)
* ✨ printTypeOptions group deprecated by [@edno](https://github.com/edno) in [#806](https://github.com/graphql-markdown/graphql-markdown/pull/806)
* 📦 bump dependency @graphql-markdown/utils from 1.1.4 to 1.2.0

### @graphql-markdown/utils@1.2.0
* :sparkles: add `isDeprecated` in graphql utils
* :sparkles: `hasDirective` now supports array in graphql utils

### @graphql-markdown/diff@1.0.7
* 📦 bump dependency @graphql-markdown/utils from 1.1.4 to 1.2.0


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.7...1.17.0

[Changes][1.17.0]


<a id="1.16.7"></a>
# [1.16.7](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16.7) - 2023-03-28

## What's Changed

:bug:  Fix undefined on undeclared root type instead of empty object reported by [@LunaticMuch](https://github.com/LunaticMuch) in [#802](https://github.com/graphql-markdown/graphql-markdown/issues/802)

❕ _This release has some significant code refactoring. If you experience regressions with this release, [please report them](https://github.com/graphql-markdown/graphql-markdown/issues/new?assignees=edno&labels=bug&template=bug_report.md&title=)._

### @graphql-markdown/docusaurus@1.16.7
* 📦 bump dependency @graphql-markdown/printer-legacy from 1.1.6 to 1.1.7
* 📦 bump dependency @graphql-markdown/core from 1.1.6 to 1.1.7

### @graphql-markdown/core@1.1.7
* 📦 bump peerDependencies @graphql-markdown/printer-legacy from 1.1.6 to 1.1.7
* 📦 bump peerDependencies @graphql-markdown/diff from 1.0.5 to 1.0.6
* 📦 bump dependency @graphql-markdown/utils from 1.1.3 to 1.1.4

### @graphql-markdown/printer-legacy@1.1.7
* ♻️ refactor printer-legacy by [@edno](https://github.com/edno) in [#763](https://github.com/graphql-markdown/graphql-markdown/pull/763)
* 📦 bump dependency @graphql-markdown/utils from 1.1.3 to 1.1.4

### @graphql-markdown/utils@1.1.4
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.11 to 7.8.12 by [@dependabot](https://github.com/dependabot) in [#781](https://github.com/graphql-markdown/graphql-markdown/pull/781)
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.12 to 7.8.13 by [@dependabot](https://github.com/dependabot) in [#794](https://github.com/graphql-markdown/graphql-markdown/pull/794)
* :bug:  fix undefined on undeclared root type instead of empty object by [@edno](https://github.com/edno) in [#803](https://github.com/graphql-markdown/graphql-markdown/pull/803)

### @graphql-markdown/diff@1.0.6
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.11 to 7.8.12 by [@dependabot](https://github.com/dependabot) in [#781](https://github.com/graphql-markdown/graphql-markdown/pull/781)
* 📦 fix(deps): update dependency @graphql-inspector/core to v4 by [@renovate](https://github.com/renovate) in [#783](https://github.com/graphql-markdown/graphql-markdown/pull/783)
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.12 to 7.8.13 by [@dependabot](https://github.com/dependabot) in [#794](https://github.com/graphql-markdown/graphql-markdown/pull/794)
* 📦 bump dependency @graphql-markdown/utils from 1.1.3 to 1.1.4


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.6...1.16.7

[Changes][1.16.7]


<a id="1.16.6"></a>
# [1.16.6](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16.6) - 2023-02-12

## What's Changed

:bug: Fix the support of `skipDocDirective` on fields, reported by [@jroith](https://github.com/jroith) in [#777](https://github.com/graphql-markdown/graphql-markdown/issues/777).

### @graphql-markdown/printer-legacy@1.1.6

* :bug: fix `skipDocDirective` on fields by [@edno](https://github.com/edno) in [#779](https://github.com/graphql-markdown/graphql-markdown/pull/779)

### @graphql-markdown/core@1.1.6

* 📦 update peerDependency @graphql-markdown/printer-legacy to 1.1.6 by [@edno](https://github.com/edno) in [#780](https://github.com/graphql-markdown/graphql-markdown/pull/780)

### @graphql-markdown/docusaurus@1.16.6

* 📦 update dependency @graphql-markdown/printer-legacy to 1.1.6 by [@edno](https://github.com/edno) in [#780](https://github.com/graphql-markdown/graphql-markdown/pull/780)
* 📦 update dependency @graphql-markdown/core to 1.1.6 by [@edno](https://github.com/edno) in [#780](https://github.com/graphql-markdown/graphql-markdown/pull/780)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.5...1.16.6

[Changes][1.16.6]


<a id="1.16.5"></a>
# [1.16.5](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16.5) - 2023-02-04

## What's Changed

🐛 fix undefined css class on returned types and related types badges.

### @graphql-markdown/printer-legacy@1.1.5

* :bug:  fix undefined css class on returned types and related types badges by [@edno](https://github.com/edno) in [#772](https://github.com/graphql-markdown/graphql-markdown/pull/772)

### @graphql-markdown/core@1.1.5

* 📦 update peerDependency @graphql-markdown/printer-legacy to 1.1.5 by [@edno](https://github.com/edno) in [#773](https://github.com/graphql-markdown/graphql-markdown/issues/773)

### @graphql-markdown/docusaurus@1.16.5

* 📦 update dependency @graphql-markdown/core to 1.1.5 by [@edno](https://github.com/edno) in [#773](https://github.com/graphql-markdown/graphql-markdown/issues/773)
* 📦 update dependency @graphql-markdown/printer-legacy to 1.1.5 by [@edno](https://github.com/edno) in [#773](https://github.com/graphql-markdown/graphql-markdown/issues/773)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.4...1.16.5

[Changes][1.16.5]


<a id="1.16.4"></a>
# [1.16.4](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16.4) - 2023-02-03

🤩  [@carolstran](https://github.com/carolstran) fixed a long due [DOM warning](https://github.com/graphql-markdown/graphql-markdown/issues/764) where `class` was used instead of `className` in React MDX component.

## What's Changed

### @graphql-markdown/docusaurus@1.16.4
* 📦 update dependency @graphql-markdown/core to 1.1.4
* 📦 update dependency @graphql-markdown/printer-legacy to 1.1.4

### @graphql-markdown/core@1.1.4
* 📦 update dependency @graphql-markdown/utils to 1.1.3
* 📦 update peerDependency @graphql-markdown/diff to 1.0.5
* 📦 update peerDependency @graphql-markdown/printer-legacy to 1.1.4

### @graphql-markdown/printer-legacy@1.1.4
* 🐛 Refactor class to className in Badge component [#765](https://github.com/graphql-markdown/graphql-markdown/issues/765) by [@carolstran](https://github.com/carolstran)
* 📦 update dependency @graphql-markdown/utils to 1.1.3

### @graphql-markdown/utils@1.1.3
* 📦 update dependency @graphql-tools/load to 7.8.11

### @graphql-markdown/diff@1.0.5
* 📦 update dependency @graphql-markdown/utils to 1.1.3
* 📦 update dependency @graphql-inspector/core to 3.5.0
* 📦 update dependency @graphql-tools/graphql-file-loader to 7.5.15
* 📦 update dependency @graphql-tools/load to 7.8.11

## New Contributors
* [@carolstran](https://github.com/carolstran) made their first contribution in [#765](https://github.com/graphql-markdown/graphql-markdown/pull/765)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.3...1.16.4

[Changes][1.16.4]


<a id="1.16.3"></a>
# [1.16.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16.3) - 2023-01-13

## What's Changed

Fix issue on root scalar types null when using JSON schema loader by [@melvey](https://github.com/melvey) 🐛 

### @graphql-markdown/utils@1.1.2
* :bug:  Handle null root types by [@melvey](https://github.com/melvey) in [#751](https://github.com/graphql-markdown/graphql-markdown/issues/751)

### @graphql-markdown/core@1.1.3
* 📦  Bump dependency @graphql-markdown/utils@1.1.2 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)
* 📦  Bump peerDependency @graphql-markdown/printer-legacy@1.1.3 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)
* 📦  Bump peerDependency @graphql-markdown/diff@1.0.4 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)

### @graphql-markdown/docusaurus@1.16.3
* 📦  Bump dependency @graphql-markdown/utils@1.1.2 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)
* 📦  Bump dependency @graphql-markdown/printer-legacy@1.1.3 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)

### @graphql-markdown/printer-legacy@1.1.3
* 📦  Bump dependency @graphql-markdown/utils@1.1.2 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)

### @graphql-markdown/diff@1.0.4
* 📦  Bump dependency @graphql-markdown/utils@1.1.2 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)
* 📦  Bump dependency @graphql-tools/graphql-file-loader@7.5.14 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)
* 📦  Bump dependency @graphql-tools/load@7.8.9 by [@edno](https://github.com/edno) in [#754](https://github.com/graphql-markdown/graphql-markdown/issues/754)

## New Contributors
* [@melvey](https://github.com/melvey) made their first contribution in [#751](https://github.com/graphql-markdown/graphql-markdown/pull/751)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.2...1.16.3

[Changes][1.16.3]


<a id="1.16.2"></a>
# [1.16.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16.2) - 2023-01-07

## What's Changed
* :construction_worker:  add custom workspace dep checker by [@edno](https://github.com/edno) in [#726](https://github.com/graphql-markdown/graphql-markdown/pull/726)
* chore(deps): update dependency @graphql-tools/graphql-file-loader to v7.5.13 by [@renovate](https://github.com/renovate) in [#730](https://github.com/graphql-markdown/graphql-markdown/pull/730)
* chore(deps): update dependency prettier to v2.8.1 by [@renovate](https://github.com/renovate) in [#731](https://github.com/graphql-markdown/graphql-markdown/pull/731)
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.6 to 7.8.8 by [@dependabot](https://github.com/dependabot) in [#733](https://github.com/graphql-markdown/graphql-markdown/pull/733)
* 📦 npm(deps): Bump json5 from 1.0.1 to 1.0.2 by [@dependabot](https://github.com/dependabot) in [#743](https://github.com/graphql-markdown/graphql-markdown/pull/743)
* 📦 npm(deps): Bump json5 from 1.0.1 to 1.0.2 by [@dependabot](https://github.com/dependabot) in [#747](https://github.com/graphql-markdown/graphql-markdown/pull/747)
* chore(deps): update dependency prettier to v2.8.2 by [@renovate](https://github.com/renovate) in [#748](https://github.com/graphql-markdown/graphql-markdown/pull/748)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.1...1.16.2

[Changes][1.16.2]


<a id="1.16.1"></a>
# [1.16.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16.1) - 2022-11-28

💥 **HOTFIX for release 1.16.0**

See [1.16.0 release notes](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16) for changes.

### @graphql-markdown/docusaurus@1.16.1
* bump package @graphql-markdown/core@1.1.1
* bump package @graphql-markdown/printer-legacy@1.1.1

### @graphql-markdown/core@1.1.1
* :bug:  fix destructure property bug on `@graphql-markdown/core` by [@edno](https://github.com/edno) in [#724](https://github.com/graphql-markdown/graphql-markdown/pull/724)

### @graphql-markdown/printer-legacy@1.1.1
* fix dependency semver pattern


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.16...1.16.1

[Changes][1.16.1]


<a id="1.16"></a>
# [1.16.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16) - 2022-11-28

❗ **DO NOT USE! Broken package `@graphql-markdown/core@1.1.0` fixed with release [1.16.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.16.1)** ❗

## What's Changed

✨ Directives are now printed with `on` location information, eg:

```graphql
directive @example on
  | FIELD
  | FRAGMENT_SPREAD
  | INLINE_FRAGMENT
```

🪄 Support excluding types by directive, [see doc](https://graphql-markdown.github.io/docs/settings#skipdocdirective).

### @graphql-markdown/docusaurus@1.16.0
* :sparkles:  exclude type by directive by [@edno](https://github.com/edno) in [#686](https://github.com/graphql-markdown/graphql-markdown/pull/686)

### @graphql-markdown/core@1.1.0
* :sparkles:  exclude type by directive by [@edno](https://github.com/edno) in [#686](https://github.com/graphql-markdown/graphql-markdown/pull/686)
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.0 to 7.8.1 by [@dependabot](https://github.com/dependabot) in [#698](https://github.com/graphql-markdown/graphql-markdown/pull/698)
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.1 to 7.8.4 by [@dependabot](https://github.com/dependabot) in [#705](https://github.com/graphql-markdown/graphql-markdown/pull/705)
* 📦 npm(deps): Bump @graphql-tools/load from 7.8.4 to 7.8.6 by [@dependabot](https://github.com/dependabot) in [#716](https://github.com/graphql-markdown/graphql-markdown/pull/716)

### @graphql-markdown/utils@1.1.0
* ✨ add directive locations by [@edno](https://github.com/edno) in [#685](https://github.com/graphql-markdown/graphql-markdown/pull/685)
* :sparkles:  exclude type by directive by [@edno](https://github.com/edno) in [#686](https://github.com/graphql-markdown/graphql-markdown/pull/686)

### @graphql-markdown/printer-legacy@1.1.0
* ✨ add directive locations by [@edno](https://github.com/edno) in [#685](https://github.com/graphql-markdown/graphql-markdown/pull/685)

### @graphql-markdown/diff@1.0.2
* bump @graphql-markdown/core to 1.1.0

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/%40graphql-markdown/docusaurus%401.15.1...1.16

[Changes][1.16]


<a id="@graphql-markdown/docusaurus@1.15.1"></a>
# [1.15 (@graphql-markdown/docusaurus@1.15.1)](https://github.com/graphql-markdown/graphql-markdown/releases/tag/@graphql-markdown/docusaurus@1.15.1) - 2022-10-23

# @graphql-markdown/docusaurus@1.15.1

`@graphql-markdown/docusaurus` is now a micro package part of the **graphql-markdown** packages ecosystem ✨ 

## ‼️ Breaking changes ‼️  

* `@graphql-tools/graphql-file-loader` is no more a dependency and must be installed separately in your Docusaurus installation.
  ```bash
  npm i @graphql-tools/graphql-file-loader
  ```
   Explicitly declare the loader in your `@graphql-markdown/docusaurus` plugin configuration, see the [doc](https://graphql-markdown.github.io/docs/advanced/schema-loading).
   ```js
  module.exports = {
    // ...
    plugins: [
      [
        "@graphql-markdown/docusaurus",
        {
          schema: "./schema/swapi.graphql",
          rootPath: "./docs", // docs will be generated under './docs/swapi' (rootPath/baseURL)
          baseURL: "swapi",
          homepage: "./docs/swapi.md",
          loaders: {
            GraphQLFileLoader: "@graphql-tools/graphql-file-loader" // local file schema
          }
        },
      ],
    ],
  };
  ```

* `diffMethod` is now set to `NONE` (disabled) by default. If you miss it, see the [doc](https://graphql-markdown.github.io/docs/settings#diffmethod).

# @graphql-markdown/core@1.0.1

Update dependency to `@graphql-markdown/utils@1.0.1`

# @graphql-markdown/utils@1.0.1

Fix issue with `@graphq-tools/graphql-file-loader` required.
See release notes for `@graphql-markdown/docusaurus@1.15.1`

# @graphql-markdown/printer-legacy@1.0.1

Update dependency to `@graphql-markdown/utils@1.0.1`

# @graphql-markdown/diff@1.0.1

Update dependency to `@graphql-markdown/utils@1.0.1`

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.14.0...@graphql-markdown/docusaurus@1.15.1

[Changes][@graphql-markdown/docusaurus@1.15.1]


<a id="1.14.0"></a>
# [1.14.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.14.0) - 2022-10-04

### ‼️ The package has been renamed to `@graphql-markdown/docusaurus`. ‼️ 

#### Migration

1.  **Remove** the old package: `npm uninstall @edno/docusaurus2-graphql-doc-generator`
2. **Install** the new package: `npm install @graphql-markdown/docusaurus`
3. **Update** `docusaurus.config.js`
    ```diff
    module.exports = {
      // ...
      plugins: [
        [
    --    "@edno/docusaurus2-graphql-doc-generator",
    ++    "@graphql-markdown/docusaurus",
          {
             // ... settings are unchanged
          },
        ],
      ],
      // ...
    };
    ```

[Changes][1.14.0]


<a id="1.13.1"></a>
# [1.13.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.13.1) - 2022-09-04

## What's Changed
* improve Docusausus TS support by [@edno](https://github.com/edno) in [#625](https://github.com/graphql-markdown/graphql-markdown/pull/625)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.13.0...1.13.1

[Changes][1.13.1]


<a id="1.13.0"></a>
# [1.13.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.13.0) - 2022-09-02

🪄 A new option for the schema loader allows custom root types in your schema (see [documentation](https://graphql-markdown.github.io/docs/advanced/custom-root-types)), based on a request from [@JaKXz](https://github.com/JaKXz).

## What's Changed
* use prepare script for husky install by [@JaKXz](https://github.com/JaKXz) in [#623](https://github.com/graphql-markdown/graphql-markdown/pull/623)
* 🐛 fix the issue when operation names are used as custom type names by [@edno](https://github.com/edno) & [@JaKXz](https://github.com/JaKXz) in [#622](https://github.com/graphql-markdown/graphql-markdown/pull/622)

## New Contributors
* [@JaKXz](https://github.com/JaKXz) made their first contribution in [#623](https://github.com/graphql-markdown/graphql-markdown/pull/623)

[Changes][1.13.0]


<a id="1.12.1"></a>
# [1.12.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.12.1) - 2022-08-27

🛠️ Align NodeJS engine min version with Docusaurus.

[Changes][1.12.1]


<a id="1.12.0"></a>
# [1.12.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.12.0) - 2022-08-27

✨ Some shiny new features making the documentation easier to navigate, based on a request from [@LunaticMuch](https://github.com/LunaticMuch).

1. **Type relations** give you information about where a type is used: operation, union, interface, type... 
2. **Parent prefix** makes it easier to read fields in type pages, especially for nested ones
3. **Type attributes badges** provide a quick overview of the field attributes such as root type, list, nullability, and groups (if you use the [grouping feature](https://graphql-markdown.github.io/docs/settings#groupbydirective))

👀  Look at [Demo 1](https://graphql-markdown.github.io/schema/schema) to see how the documentation renders with those options.

ℹ️  All those options are enabled by default, but they can be toggled off if you don't need them, see the [documentation](https://graphql-markdown.github.io/docs/settings#printtypeoptions).

💅 Those changes have also been a good opportunity for cleaning the MDX structures in the Markdown generated files.


## What's Changed
* 📦 npm(deps): Bump @graphql-tools/load from 7.7.0 to 7.7.1 by [@dependabot](https://github.com/dependabot) in [#590](https://github.com/graphql-markdown/graphql-markdown/pull/590)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.4.0 to 7.5.0 by [@dependabot](https://github.com/dependabot) in [#589](https://github.com/graphql-markdown/graphql-markdown/pull/589)
* Update dependency graphql to v16.6.0 by [@renovate](https://github.com/renovate) in [#605](https://github.com/graphql-markdown/graphql-markdown/pull/605)
* 📦 npm(deps): Bump @graphql-tools/load from 7.7.1 to 7.7.4 by [@dependabot](https://github.com/dependabot) in [#602](https://github.com/graphql-markdown/graphql-markdown/pull/602)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.5.0 to 7.5.2 by [@dependabot](https://github.com/dependabot) in [#601](https://github.com/graphql-markdown/graphql-markdown/pull/601)
* :sparkles:  implement type relation map ([#585](https://github.com/graphql-markdown/graphql-markdown/issues/585)) by [@edno](https://github.com/edno) in [#595](https://github.com/graphql-markdown/graphql-markdown/pull/595)
* ✨ add badges to type information by [@edno](https://github.com/edno) in [#610](https://github.com/graphql-markdown/graphql-markdown/pull/610)
* :sparkles:  add doc group to type badges by [@edno](https://github.com/edno) in [#611](https://github.com/graphql-markdown/graphql-markdown/pull/611)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.11.0...1.12.0


[Changes][1.12.0]


<a id="1.11.0"></a>
# [1.11.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.11.0) - 2022-07-17

✨ New [documentation option](https://graphql-markdown.github.io/docs/settings#docoptions) `index` for generating index page for schema categories (eg. queries, inputs, mutations...) powered by [Docusaurus generated index](https://docusaurus.io/docs/sidebar/items#generated-index-page) feature. You can see the option in action in [Demo 2](https://graphql-markdown.github.io/group-by/category/directives).

## What's Changed
* 📦 npm(deps): Bump @graphql-inspector/core from 3.1.2 to 3.2.0 by [@dependabot](https://github.com/dependabot) in [#572](https://github.com/graphql-markdown/graphql-markdown/pull/572)
* :sparkles:  add support for generated category index by [@edno](https://github.com/edno) in [#575](https://github.com/graphql-markdown/graphql-markdown/pull/575)
* 🧪 improve code coverage by [@edno](https://github.com/edno) in [#577](https://github.com/graphql-markdown/graphql-markdown/pull/577)
* 🧪 update StrykerJS config by [@edno](https://github.com/edno) in [#578](https://github.com/graphql-markdown/graphql-markdown/pull/578)
* :construction_worker:  trigger doc generation on release by [@edno](https://github.com/edno) in [#582](https://github.com/graphql-markdown/graphql-markdown/pull/582)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.10.3...1.11.0

[Changes][1.11.0]


<a id="1.10.3"></a>
# [1.10.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.10.3) - 2022-07-05

## What's Changed
* 📦 npm(deps): Bump @graphql-tools/load from 7.5.13 to 7.5.14 by [@dependabot](https://github.com/dependabot) in [#549](https://github.com/graphql-markdown/graphql-markdown/pull/549)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.3.14 to 7.3.15 by [@dependabot](https://github.com/dependabot) in [#550](https://github.com/graphql-markdown/graphql-markdown/pull/550)
* Configure Renovate by [@renovate](https://github.com/renovate) in [#553](https://github.com/graphql-markdown/graphql-markdown/pull/553)
* Pin dependencies by [@renovate](https://github.com/renovate) in [#554](https://github.com/graphql-markdown/graphql-markdown/pull/554)
* 📦 npm(deps): Bump @graphql-tools/load from 7.5.14 to 7.6.0 by [@dependabot](https://github.com/dependabot) in [#561](https://github.com/graphql-markdown/graphql-markdown/pull/561)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.3.15 to 7.3.16 by [@dependabot](https://github.com/dependabot) in [#562](https://github.com/graphql-markdown/graphql-markdown/pull/562)
* :test_tube:  fix smoke test Url loader config by [@edno](https://github.com/edno) in [#571](https://github.com/graphql-markdown/graphql-markdown/pull/571)
* 📦 npm(deps): Bump @graphql-tools/load from 7.6.0 to 7.7.0 by [@dependabot](https://github.com/dependabot) in [#570](https://github.com/graphql-markdown/graphql-markdown/pull/570)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.3.16 to 7.4.0 by [@dependabot](https://github.com/dependabot) in [#568](https://github.com/graphql-markdown/graphql-markdown/pull/568)

## New Contributors
* [@renovate](https://github.com/renovate) made their first contribution in [#553](https://github.com/graphql-markdown/graphql-markdown/pull/553)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.10.2...1.10.3

[Changes][1.10.3]


<a id="1.10.2"></a>
# [1.10.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.10.2) - 2022-06-04

This release provides several fixes affecting the rendering of array/list nested types.

## What's Changed
* ♻️ code refactoring by [@edno](https://github.com/edno) in [#541](https://github.com/graphql-markdown/graphql-markdown/pull/541)
* :bug:  fix rendering default array enum by [@edno](https://github.com/edno) in [#544](https://github.com/graphql-markdown/graphql-markdown/pull/544)
* :bug:  fix incorrect link format for arg array types by [@edno](https://github.com/edno) in [#545](https://github.com/graphql-markdown/graphql-markdown/pull/545)
* 🐛  fix printer lib broken logic for nested types by [@edno](https://github.com/edno) in [#546](https://github.com/graphql-markdown/graphql-markdown/pull/546)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.10.1...1.10.2

[Changes][1.10.2]


<a id="1.10.1"></a>
# [1.10.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.10.1) - 2022-05-25

## What's Changed
* 📦 npm(deps): Bump @graphql-tools/load from 7.5.11 to 7.5.13 by [@dependabot](https://github.com/dependabot) in [#532](https://github.com/graphql-markdown/graphql-markdown/pull/532)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.3.12 to 7.3.14 by [@dependabot](https://github.com/dependabot) in [#531](https://github.com/graphql-markdown/graphql-markdown/pull/531)
* 🐛 fix default value `0` not rendered in doc by [@edno](https://github.com/edno) in [#537](https://github.com/graphql-markdown/graphql-markdown/pull/537)
* :bug:  fix missing nullability flag in doc by [@edno](https://github.com/edno) in [#538](https://github.com/graphql-markdown/graphql-markdown/pull/538)
* :bug:  fix missing `[]` for list entity type by [@edno](https://github.com/edno) in [#539](https://github.com/graphql-markdown/graphql-markdown/pull/539)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.10.0...1.10.1

[Changes][1.10.1]


<a id="1.10.0"></a>
# [1.10.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.10.0) - 2022-05-18

✨ New options available for disabling Docusaurus navigation buttons and table of content for schema documentation pages. 
More information in the [documentation](https://graphql-markdown.github.io/docs/settings#docoptions).

## What's Changed
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.3.9 to 7.3.10 by [@dependabot](https://github.com/dependabot) in [#507](https://github.com/graphql-markdown/graphql-markdown/pull/507)
* 📦 npm(deps): Bump @graphql-tools/load from 7.5.8 to 7.5.9 by [@dependabot](https://github.com/dependabot) in [#508](https://github.com/graphql-markdown/graphql-markdown/pull/508)
* 📦 npm(deps): Bump @graphql-tools/load from 7.5.9 to 7.5.10 by [@dependabot](https://github.com/dependabot) in [#509](https://github.com/graphql-markdown/graphql-markdown/pull/509)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.3.10 to 7.3.11 by [@dependabot](https://github.com/dependabot) in [#511](https://github.com/graphql-markdown/graphql-markdown/pull/511)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.3.11 to 7.3.12 by [@dependabot](https://github.com/dependabot) in [#522](https://github.com/graphql-markdown/graphql-markdown/pull/522)
* 📦 npm(deps): Bump @graphql-tools/load from 7.5.10 to 7.5.11 by [@dependabot](https://github.com/dependabot) in [#525](https://github.com/graphql-markdown/graphql-markdown/pull/525)
* :sparkles: add doc options support by [@edno](https://github.com/edno) in [#528](https://github.com/graphql-markdown/graphql-markdown/pull/528)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.9.3...1.10.0

[Changes][1.10.0]


<a id="1.9.3"></a>
# [1.9.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.9.3) - 2022-04-14

## What's Changed
* 📦 npm(deps): bump @graphql-tools/load from 7.5.3 to 7.5.5 by [@dependabot](https://github.com/dependabot) in [#487](https://github.com/graphql-markdown/graphql-markdown/pull/487)
* 📦 npm(deps): bump @graphql-tools/graphql-file-loader from 7.3.5 to 7.3.7 by [@dependabot](https://github.com/dependabot) in [#484](https://github.com/graphql-markdown/graphql-markdown/pull/484)
* 📦 npm(deps): Bump @graphql-tools/load from 7.5.5 to 7.5.6 by [@dependabot](https://github.com/dependabot) in [#488](https://github.com/graphql-markdown/graphql-markdown/pull/488)
* 📦 npm(deps): Bump ansi-regex from 3.0.0 to 3.0.1 by [@dependabot](https://github.com/dependabot) in [#491](https://github.com/graphql-markdown/graphql-markdown/pull/491)
* 📦 npm(deps): Bump @graphql-inspector/core from 3.1.1 to 3.1.2 by [@dependabot](https://github.com/dependabot) in [#490](https://github.com/graphql-markdown/graphql-markdown/pull/490)
* :recycle: code refactoring by [@edno](https://github.com/edno) in [#492](https://github.com/graphql-markdown/graphql-markdown/pull/492)
* :bug:  remove blank line from code block by [@edno](https://github.com/edno) in [#498](https://github.com/graphql-markdown/graphql-markdown/pull/498)
* :package:  update dependencies by [@edno](https://github.com/edno) in [#500](https://github.com/graphql-markdown/graphql-markdown/pull/500)
* 📦 npm(deps): Bump @graphql-tools/graphql-file-loader from 7.3.8 to 7.3.9 by [@dependabot](https://github.com/dependabot) in [#505](https://github.com/graphql-markdown/graphql-markdown/pull/505)
* 📦 npm(deps): Bump @graphql-tools/load from 7.5.7 to 7.5.8 by [@dependabot](https://github.com/dependabot) in [#506](https://github.com/graphql-markdown/graphql-markdown/pull/506)


**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.9.2...1.9.3

[Changes][1.9.3]


<a id="1.9.2"></a>
# [1.9.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.9.2) - 2022-03-25

## What's Changed
* :memo: move online docs to dedicated repo by [@edno](https://github.com/edno) in [#475](https://github.com/graphql-markdown/graphql-markdown/pull/475)
* :bug:  update so the keyword input displays by [@coder2034](https://github.com/coder2034) in [#480](https://github.com/graphql-markdown/graphql-markdown/pull/480)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.9.1...1.9.2

[Changes][1.9.2]


<a id="1.9.1"></a>
# [1.9.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.9.1) - 2022-03-20

No functional changes in the package, only repo location changed to https://github.com/graphql-markdown/graphql-markdown.

## What's Changed
* :package:  add commitizen by [@elias-pap](https://github.com/elias-pap) in [#465](https://github.com/graphql-markdown/graphql-markdown/pull/465)
* :technologist: move repo to graphql-markdown org by [@edno](https://github.com/edno) in [#470](https://github.com/graphql-markdown/graphql-markdown/pull/470)
* :memo: fix Docusaurus links by [@edno](https://github.com/edno) in [#473](https://github.com/graphql-markdown/graphql-markdown/pull/473)

**Full Changelog**: https://github.com/graphql-markdown/graphql-markdown/compare/1.9.0...1.9.1


[Changes][1.9.1]


<a id="1.9.0"></a>
# [1.9.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.9.0) - 2022-03-13

This version comes with plugin multi-instance support, by [@elias-pap](https://github.com/elias-pap).
You can read more about it in the [documentation](https://github.com/edno/graphql-markdown#plugin-multi-instance).

## What's Changed
* feat: add multi-instance support by [@elias-pap](https://github.com/elias-pap) in [edno/graphql-markdown#449](https://github.com/edno/graphql-markdown/pull/449)
* Update github actions workflows by [@edno](https://github.com/edno) in [edno/graphql-markdown#455](https://github.com/edno/graphql-markdown/pull/455)
* code refactoring by [@edno](https://github.com/edno) in [edno/graphql-markdown#459](https://github.com/edno/graphql-markdown/pull/459)
* test: improve coverage by [@elias-pap](https://github.com/elias-pap) in [edno/graphql-markdown#460](https://github.com/edno/graphql-markdown/pull/460)
* docs(README.md): add multi-instance usage by [@elias-pap](https://github.com/elias-pap) in [edno/graphql-markdown#462](https://github.com/edno/graphql-markdown/pull/462)
* add pr template by [@edno](https://github.com/edno) in [edno/graphql-markdown#464](https://github.com/edno/graphql-markdown/pull/464)

## New Contributors
* [@elias-pap](https://github.com/elias-pap) made their first contribution in [edno/graphql-markdown#449](https://github.com/edno/graphql-markdown/pull/449)

**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.8.5...1.9.0

[Changes][1.9.0]


<a id="1.8.5"></a>
# [1.8.5](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.8.5) - 2022-02-24

## What's Changed
* Fix compilation error for `@specifiedBy` directives by adding a newline by [@jlndk](https://github.com/jlndk) in [edno/graphql-markdown#447](https://github.com/edno/graphql-markdown/pull/447)

## New Contributors
* [@jlndk](https://github.com/jlndk) made their first contribution in [edno/graphql-markdown#447](https://github.com/edno/graphql-markdown/pull/447)

**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.8.4...1.8.5

[Changes][1.8.5]


<a id="1.8.4"></a>
# [1.8.4](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.8.4) - 2022-02-21

You can now [try](https://github.com/edno/graphql-markdown/tree/1.8.4#try-it) GraphQL Markdown with our live sandbox.

## What's Changed
* Improve schema index page by [@edno](https://github.com/edno) in [edno/graphql-markdown#446](https://github.com/edno/graphql-markdown/pull/446)

**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.8.3...1.8.4

[Changes][1.8.4]


<a id="1.8.3"></a>
# [1.8.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.8.3) - 2022-02-17

## What's Changed
* Fix: apply `groupByDirective` option from config file by [@davidyaha](https://github.com/davidyaha) in [edno/graphql-markdown#442](https://github.com/edno/graphql-markdown/pull/442)

## New Contributors
* [@davidyaha](https://github.com/davidyaha) made their first contribution in [edno/graphql-markdown#442](https://github.com/edno/graphql-markdown/pull/442)

**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.8.2...1.8.3

[Changes][1.8.3]


<a id="1.8.2"></a>
# [1.8.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.8.2) - 2022-01-15

Fix NPM package containing extra files (no code change)

[Changes][1.8.2]


<a id="1.8.1"></a>
# [1.8.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.8.1) - 2022-01-15

## What's Changed
* fix hasPrettierModule by [@edno](https://github.com/edno) in [edno/graphql-markdown#427](https://github.com/edno/graphql-markdown/pull/427)


**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.8.0...1.8.1

[Changes][1.8.1]


<a id="1.8.0"></a>
# [1.8.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.8.0) - 2022-01-15

The package continues shrinking by size and by number of dependencies.

![Screenshot 2022-01-15 at 14 12 43](https://user-images.githubusercontent.com/324670/149623081-c28c20a2-2506-4361-924a-e876a31d27a4.png)
Source: [Bundlephobia](https://bundlephobia.com/scan-results?packages=@edno/docusaurus2-graphql-doc-generator@1.5.0,@edno/docusaurus2-graphql-doc-generator@1.6.0,@edno/docusaurus2-graphql-doc-generator@1.7.0,@edno/docusaurus2-graphql-doc-generator@1.8.0&sortMode=alphabetic)

## What's Changed
* remove picocolors dependency by [@edno](https://github.com/edno) in [edno/graphql-markdown#422](https://github.com/edno/graphql-markdown/pull/422)
* prettier as optional peer dependency by [@edno](https://github.com/edno) in [edno/graphql-markdown#423](https://github.com/edno/graphql-markdown/pull/423)

## Maintenance
* fix sonarcloud code smells by [@edno](https://github.com/edno) in [edno/graphql-markdown#402](https://github.com/edno/graphql-markdown/pull/402)
* fix smoke test failing on node warning by [@edno](https://github.com/edno) in [edno/graphql-markdown#415](https://github.com/edno/graphql-markdown/pull/415)
* fix docker command for running demo by [@edno](https://github.com/edno) in [edno/graphql-markdown#424](https://github.com/edno/graphql-markdown/pull/424)
* update package.json entries by [@edno](https://github.com/edno) in [edno/graphql-markdown#426](https://github.com/edno/graphql-markdown/pull/426)
* update package dependencies by [@edno](https://github.com/edno) in [edno/graphql-markdown#425](https://github.com/edno/graphql-markdown/pull/425)

**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.7.0...1.8.0

[Changes][1.8.0]


<a id="1.7.0"></a>
# [1.7.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.7.0) - 2021-11-21

## Breaking change ⚠️ 
* GraphQL package is now a peer dependency by [@edno](https://github.com/edno) in [edno/graphql-markdown#399](https://github.com/edno/graphql-markdown/pull/399)

> **You need to add `graphql` dependency to your project if not already installed.**


**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.6.0...1.7.0

[Changes][1.7.0]


<a id="1.6.0"></a>
# [1.6.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.6.0) - 2021-11-16

This version comes with a new feature for grouping documentation using GraphQL directives, by [@coder2034](https://github.com/coder2034). 
You can read more about it in the [documentation](https://edno.github.io/graphql-markdown/#about-groupbydirective), and you can see [a demo here](https://edno.github.io/graphql-markdown/group-by).

## What's Changed
* add feature for grouping by category by [@coder2034](https://github.com/coder2034) in [edno/graphql-markdown#358](https://github.com/edno/graphql-markdown/pull/358)
* fix pages count in summary by [@edno](https://github.com/edno) in [edno/graphql-markdown#375](https://github.com/edno/graphql-markdown/pull/375)
* add contributing guidelines by [@edno](https://github.com/edno) in [edno/graphql-markdown#379](https://github.com/edno/graphql-markdown/pull/379)

## New Contributors
* [@coder2034](https://github.com/coder2034) made their first contribution in [edno/graphql-markdown#358](https://github.com/edno/graphql-markdown/pull/358)

**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.5.4...1.6.0

[Changes][1.6.0]


<a id="1.5.4"></a>
# [1.5.4](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.5.4) - 2021-10-25

## What's Changed
* Fix missing generated.md ([#371](https://github.com/graphql-markdown/graphql-markdown/issues/371)) by [@edno](https://github.com/edno) in [edno/graphql-markdown#372](https://github.com/edno/graphql-markdown/pull/372)


**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.5.3...1.5.4

[Changes][1.5.4]


<a id="1.5.3"></a>
# [1.5.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.5.3) - 2021-10-24

🔴  **The package is missing `assets/generated.md`, this can be fixed using the `homepage` option and downloading the missing file [here](https://raw.githubusercontent.com/edno/graphql-markdown/main/assets/generated.md).** ([#371](https://github.com/graphql-markdown/graphql-markdown/issues/371))

## What's Changed
* Add options customization in loaders by [@GuiHash](https://github.com/GuiHash) in [edno/graphql-markdown#365](https://github.com/edno/graphql-markdown/pull/365)

## Maintenance
* Fix actions not triggered for external PRs by [@edno](https://github.com/edno) in [edno/graphql-markdown#359](https://github.com/edno/graphql-markdown/pull/359)
* Remove lodash and slugify dependencies by [@edno](https://github.com/edno) in [edno/graphql-markdown#361](https://github.com/edno/graphql-markdown/pull/361)
* Remove nyc, npm and yarn from dev dependencies by [@edno](https://github.com/edno) in [edno/graphql-markdown#364](https://github.com/edno/graphql-markdown/pull/364)
* Reduce Jest memory usage by [@edno](https://github.com/edno) in [edno/graphql-markdown#363](https://github.com/edno/graphql-markdown/pull/363)

## New Contributors
* [@GuiHash](https://github.com/GuiHash) made their first contribution in [edno/graphql-markdown#365](https://github.com/edno/graphql-markdown/pull/365)

**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.5.1...1.5.3

[Changes][1.5.3]


<a id="1.5.1"></a>
# [1.5.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.5.1) - 2021-10-19

## What's Changed
* Fix MDX renderer error with curly braces by [@edno](https://github.com/edno) in [edno/graphql-markdown#356](https://github.com/edno/graphql-markdown/pull/356)


**Full Changelog**: https://github.com/edno/graphql-markdown/compare/1.5.0...1.5.1

[Changes][1.5.1]


<a id="1.5.0"></a>
# [1.5.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.5.0) - 2021-10-09

### 💥 BREAKING CHANGE💥 

Starting version `1.5.0`, `docusaurus2-graphql-doc-generator` only provides `graphql-file-loader` document loader out-of-the-box.
Thus, by default, the `schema` default loading expects a local GraphQL schema definition file (`*.graphql`).

See [`loaders` option documentation](README.md#loaders) in [README](README.md) file.

For a full compatibility with previous versions, add the following packages to your Docusaurus project:

```shell
yarn add @graphql-tools/url-loader @graphql-tools/json-file-loader
```

Once installed, you can declare both loaders into `docusaurus2-graphql-doc-generator` configuration:

```js
plugins: [
  [
    '@edno/docusaurus2-graphql-doc-generator',
    {
      //... existing configuration
      loaders: {
        UrlLoader: "@graphql-tools/url-loader",
        JsonFileLoader: "@graphql-tools/json-file-loader"
      }
    },
  ],
]
```

*Note, you don't need to re-declare `graphql-file-loader` since it is provided out-of-the-box.*

> #### Why this change?
> There are several reasons behind this change:
> - Reducing dependencies footprint and management
> - More flexibility as more GraphQL document loaders become available
> - Preparation work for version 2.0

### Other changes

More dependencies removed: `moment`, `chalk` (replaced by `picocolors`), `colors` (replaced by `picocolors`).

[Changes][1.5.0]


<a id="1.4.3"></a>
# [1.4.3](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.4.3) - 2021-10-04

Technical maintenance:
 - Improve devx (CI, testing)
 - Update dependencies
 - Remove extra files from package (reduced size by about 5kB)

[Changes][1.4.3]


<a id="1.4.2"></a>
# [1.4.2](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.4.2) - 2021-09-09

Reduce the size of the package from 348 kB to 44.6 kB.

[Changes][1.4.2]


<a id="1.4.1"></a>
# [1.4.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.4.1) - 2021-09-06

Fix issues with Windows OS ([#201](https://github.com/graphql-markdown/graphql-markdown/issues/201), [#287](https://github.com/graphql-markdown/graphql-markdown/issues/287), [#288](https://github.com/graphql-markdown/graphql-markdown/issues/288)).

[Changes][1.4.1]


<a id="1.4.0"></a>
# [1.4.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.4.0) - 2021-08-15

[@jineshshah36](https://github.com/jineshshah36) spotted a bug ([#234](https://github.com/graphql-markdown/graphql-markdown/issues/234)) and submitted a fix that was worth another release 😃 

- Fix default value handling for `Int` when not set ([#235](https://github.com/graphql-markdown/graphql-markdown/issues/235) by [@jineshshah36](https://github.com/jineshshah36))

- Upgrade `graphql-tools` to version 7.

[Changes][1.4.0]


<a id="1.3.1"></a>
# [1.3.1](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.3.1) - 2021-08-04

Fix 1.3.0 packaging issue (missing files [#254](https://github.com/graphql-markdown/graphql-markdown/issues/254) reported by [@dkershner6](https://github.com/dkershner6))

[Changes][1.3.1]


<a id="1.3.0"></a>
# [1.3.0](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.3.0) - 2021-07-12

> **BROKEN PACKAGE FIXED IN 1.3.1**

**~This is the last release for the version 1 (a beta for the version 2 will be soon release).~**

- move from plugin generated toolbar to Docusaurus auto-generated toolbar
- fix some async issues that may cause the server to crash when starting
- dependencies updates

⚠️  If you use a custom homepage (see [options](https://github.com/edno/graphql-markdown#options)), then you will need to add the metadata `sidebar_position: 1` to ensure that it is shown at the top of the sidebar (see [README](https://github.com/edno/graphql-markdown#home-page)).

[Changes][1.3.0]


<a id="1.2.2"></a>
# [1.2.2-beta](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.2.2) - 2021-06-02

Fix [#223](https://github.com/graphql-markdown/graphql-markdown/issues/223) where `@specifiedBy` MDX was breaking Docusaurus parser.

Fix homepage slug that was not set properly (please open an issue if this impacts your current setup).

[Changes][1.2.2]


<a id="1.2.1"></a>
# [1.2.1-beta](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.2.1) - 2021-05-29

Remove unused dependency

[Changes][1.2.1]


<a id="1.2.0-beta"></a>
# [1.2.0-beta](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.2.0-beta) - 2021-05-13

Add support of the directive `specifiedBy` for type `scalar`

<img width="535" alt="Screenshot 2021-05-13 at 14 30 27" src="https://user-images.githubusercontent.com/324670/118126279-699b9f80-b3f8-11eb-9eaa-c3b591e57ba0.png">

Update display of the directive `@deprecated` using Docusaurus CSS instead of custom React component

| Before  | After  |
|---|---|
| <img width="556" alt="Screenshot 2021-05-13 at 14 43 42" src="https://user-images.githubusercontent.com/324670/118127184-ac11ac00-b3f9-11eb-8fe8-564b9867d596.png">  | <img width="576" alt="Screenshot 2021-05-13 at 14 41 45" src="https://user-images.githubusercontent.com/324670/118127188-acaa4280-b3f9-11eb-84f9-b973f97be0b9.png">  |

[Changes][1.2.0-beta]


<a id="1.1.1-beta"></a>
# [1.1.1-beta](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.1.1-beta) - 2021-05-10

Upgrade dependencies.

[Changes][1.1.1-beta]


<a id="1.1.0-beta"></a>
# [1.1.0-beta](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.1.0-beta) - 2020-11-15

Added support for `@deprecated` types and fields.

[Changes][1.1.0-beta]


<a id="1.0.0-beta"></a>
# [1.0.0-beta](https://github.com/graphql-markdown/graphql-markdown/releases/tag/1.0.0-beta) - 2020-10-24

1.0.0 (beta) is ready for use 🎉 

For a local demo, you can clone this repository and run the `demo` command:
```shell
git clone https://github.com/edno/docusaurus2-graphql-doc-generator.git
yarn
yarn demo
```
Then open the URL [`http://localhost:8080/docs/schema`](http://localhost:8080/docs/schema) in your browser 🚀 

[Changes][1.0.0-beta]


[1.46.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.45.1...1.46.0
[1.45.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.45.0...1.45.1
[1.45.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.44.1...1.45.0
[1.44.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.44.0...1.44.1
[1.44.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.43.1...1.44.0
[1.43.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.43.0...1.43.1
[1.43.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.42.0...1.43.0
[1.42.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.41.0...1.42.0
[1.41.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.40.0...1.41.0
[1.40.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.39.0...1.40.0
[1.39.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.38.1...1.39.0
[1.38.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.38.0...1.38.1
[1.38.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.37.0...1.38.0
[1.37.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.36.0...1.37.0
[1.36.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.35.2...1.36.0
[1.35.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.35.1...1.35.2
[1.35.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.35.0...1.35.1
[1.35.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.34.0...1.35.0
[1.34.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.33.0...1.34.0
[1.33.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.32.1...1.33.0
[1.32.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.32.0...1.32.1
[1.32.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.31.2...1.32.0
[1.31.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.31.0...1.31.2
[1.31.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.30.3...1.31.0
[1.30.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.30.2...1.30.3
[1.30.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.30.1...1.30.2
[1.30.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.30.0...1.30.1
[1.30.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.29.1...1.30.0
[1.29.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.29.0...1.29.1
[1.29.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.28.0...1.29.0
[1.28.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.27.0...1.28.0
[1.27.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.26.4...1.27.0
[1.26.4]: https://github.com/graphql-markdown/graphql-markdown/compare/1.26.3...1.26.4
[1.26.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.26.2...1.26.3
[1.26.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.26.0...1.26.2
[1.26.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.25.0...1.26.0
[1.25.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.4...1.25.0
[1.24.4]: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.3...1.24.4
[1.24.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.2...1.24.3
[1.24.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.1...1.24.2
[1.24.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.24.0...1.24.1
[1.24.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.23.0...1.24.0
[1.23.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.22.0...1.23.0
[1.22.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.21.3...1.22.0
[1.21.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.21.2...1.21.3
[1.21.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.21.1...1.21.2
[1.21.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.21.0...1.21.1
[1.21.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.4...1.21.0
[1.20.4]: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.3...1.20.4
[1.20.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.2...1.20.3
[1.20.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.1...1.20.2
[1.20.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.20.0...1.20.1
[1.20.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.19.0...1.20.0
[1.19.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.18.2...1.19.0
[1.18.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.18.1...1.18.2
[1.18.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.18.0...1.18.1
[1.18.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.17.3...1.18.0
[1.17.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.17.2...1.17.3
[1.17.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.17.1...1.17.2
[1.17.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.17.0...1.17.1
[1.17.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.7...1.17.0
[1.16.7]: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.6...1.16.7
[1.16.6]: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.5...1.16.6
[1.16.5]: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.4...1.16.5
[1.16.4]: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.3...1.16.4
[1.16.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.2...1.16.3
[1.16.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.16.1...1.16.2
[1.16.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.16...1.16.1
[1.16]: https://github.com/graphql-markdown/graphql-markdown/compare/@graphql-markdown/docusaurus@1.15.1...1.16
[@graphql-markdown/docusaurus@1.15.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.14.0...@graphql-markdown/docusaurus@1.15.1
[1.14.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.13.1...1.14.0
[1.13.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.13.0...1.13.1
[1.13.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.12.1...1.13.0
[1.12.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.12.0...1.12.1
[1.12.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.11.0...1.12.0
[1.11.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.10.3...1.11.0
[1.10.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.10.2...1.10.3
[1.10.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.10.1...1.10.2
[1.10.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.10.0...1.10.1
[1.10.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.9.3...1.10.0
[1.9.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.9.2...1.9.3
[1.9.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.9.1...1.9.2
[1.9.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.9.0...1.9.1
[1.9.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.8.5...1.9.0
[1.8.5]: https://github.com/graphql-markdown/graphql-markdown/compare/1.8.4...1.8.5
[1.8.4]: https://github.com/graphql-markdown/graphql-markdown/compare/1.8.3...1.8.4
[1.8.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.8.2...1.8.3
[1.8.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.8.1...1.8.2
[1.8.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.8.0...1.8.1
[1.8.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.7.0...1.8.0
[1.7.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.6.0...1.7.0
[1.6.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.5.4...1.6.0
[1.5.4]: https://github.com/graphql-markdown/graphql-markdown/compare/1.5.3...1.5.4
[1.5.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.5.1...1.5.3
[1.5.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.5.0...1.5.1
[1.5.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.4.3...1.5.0
[1.4.3]: https://github.com/graphql-markdown/graphql-markdown/compare/1.4.2...1.4.3
[1.4.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.4.1...1.4.2
[1.4.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.4.0...1.4.1
[1.4.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.3.1...1.4.0
[1.3.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.3.0...1.3.1
[1.3.0]: https://github.com/graphql-markdown/graphql-markdown/compare/1.2.2...1.3.0
[1.2.2]: https://github.com/graphql-markdown/graphql-markdown/compare/1.2.1...1.2.2
[1.2.1]: https://github.com/graphql-markdown/graphql-markdown/compare/1.2.0-beta...1.2.1
[1.2.0-beta]: https://github.com/graphql-markdown/graphql-markdown/compare/1.1.1-beta...1.2.0-beta
[1.1.1-beta]: https://github.com/graphql-markdown/graphql-markdown/compare/1.1.0-beta...1.1.1-beta
[1.1.0-beta]: https://github.com/graphql-markdown/graphql-markdown/compare/1.0.0-beta...1.1.0-beta
[1.0.0-beta]: https://github.com/graphql-markdown/graphql-markdown/tree/1.0.0-beta

<!-- Generated by https://github.com/rhysd/changelog-from-release v3.9.1 -->
