---
sidebar_position: 40
description: Write a custom diff module for GraphQL-Markdown schema change detection. How core loads the module, the DiffModule contract, and minimal and full implementation examples.
keywords:
  - GraphQL-Markdown diff module
  - custom diff module
  - schema change detection
  - DiffModule contract
  - pluggable diff
---

# Custom diff module

The [`diffMethod`](/docs/reference/settings#diffmethod) object form delegates schema change detection to a module you choose: `{ module, method, options? }`. You can use a first-party module or write your own. This page covers both. For the setting itself, see [`diffMethod`](/docs/reference/settings#diffmethod) in the settings reference.

## Choose a module

| Module                                                                     | Methods                      | Use it to                                                                                         |
| -------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------- |
| `@graphql-markdown/diff` (start here)                                      | `SCHEMA-DIFF`, `SCHEMA-HASH` | compare with the schema of the last generation                                                    |
| `@graphql-markdown/diff-inspector`                                         | `SCHEMA-DIFF`                | ignore some changes with [rules](/docs/reference/settings#diffmethod)                             |
| [`@graphql-markdown/diff-git`](#compare-with-a-git-revision-with-diff-git) | `SCHEMA-DIFF`                | compare with a git revision in CI, where [`tmpDir`](/docs/reference/settings#tmpdir) starts empty |

## Compare with a git revision with diff-git

`@graphql-markdown/diff-git` answers one question: are the docs out of date? It is meant for CI. There, `tmpDir` is empty, so `@graphql-markdown/diff` always regenerates.

```shell
npm install @graphql-markdown/diff-git
```

```js
diffMethod: {
  module: "@graphql-markdown/diff-git",
  method: "SCHEMA-DIFF",
  options: { ref: "origin/main" },
},
```

`ref` is required. It is a branch, `origin/<branch>`, a tag or a commit sha.

After each generation, the module records the schema in `tmpDir`. On the next run:

| Record in `tmpDir`               | Result                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------- |
| Same as the schema               | Skipped                                                                      |
| Differs from the schema          | Regenerated                                                                  |
| None (for example a fresh clone) | The schema is compared with the one committed at `ref`. No change means skip |

Keep in mind:

- With your own [`homepage`](/docs/reference/settings#homepage) file, a run without a record in `tmpDir` always regenerates the docs, because the homepage is not compared with `ref`. The built-in homepage has no such limit.
- A settings change does not count as a schema change: see [changes that need `--force`](/docs/reference/settings#diffmethod).
- Loader options that change the schema, such as [`rootTypes`](/docs/guides/custom-root-types), are not applied to the schema at `ref`. A run without a record then always regenerates the docs.
- `SCHEMA-DIFF` is the only method. There are no rules (use `@graphql-markdown/diff-inspector`).
- You cannot set it in [`changelog.diff`](/docs/reference/settings#changelogdiff), which needs a module that compares two schemas.

### Set up CI

Skipping needs the existing docs in the output folder. If you do not commit them, restore them before the run. Otherwise, every run regenerates them. A run without a record assumes that these docs were built from `ref`.

#### Pull requests

`actions/checkout` does not fetch the base branch in a pull request job, so fetch it before the generation. Replace `main` with your base branch:

```yaml title=".github/workflows/docs.yml"
- uses: actions/checkout@v4
- run: git fetch --depth=1 origin main:refs/remotes/origin/main
- run: npm ci
# Restore the existing docs here, if they are not committed.
- run: npx docusaurus graphql-to-doc
```

The changelog `git` source needs the full history. In that case, set [`fetch-depth: 0`](/docs/guides/schema-changelog#git-source-default) on `actions/checkout` and remove the `git fetch` step. It also fetches the base branch.

#### One configuration, two refs

In a JavaScript configuration file, read the ref from an environment variable:

```js
options: { ref: process.env.DOCS_REF || "origin/main" },
```

A `.graphqlrc.yml` file can read environment variables too. GraphQL Config replaces `${NAME}`, or `${NAME:default}` with a default value:

```yaml title=".graphqlrc.yml"
extensions:
  graphql-markdown:
    diffMethod:
      module: "@graphql-markdown/diff-git"
      method: "SCHEMA-DIFF"
      options:
        ref: "${DOCS_REF:origin/main}"
```

#### Deploy jobs

Set `DOCS_REF` to the last deployed tag or commit sha, and fetch it. Do not use `origin/main`: the pushed commit would be compared with itself, and nothing would be regenerated.

In this example, your deployment stores the deployed full sha in the `DEPLOYED_SHA` repository variable:

```yaml title=".github/workflows/deploy.yml"
- uses: actions/checkout@v4
- if: vars.DEPLOYED_SHA != ''
  run: git fetch --depth=1 origin "$DOCS_REF"
  # For a tag: git fetch --depth=1 origin tag v1.2.0
  env:
    DOCS_REF: ${{ vars.DEPLOYED_SHA }}
- run: npm ci
# Restore the previously deployed docs here.
- run: npx docusaurus graphql-to-doc
  env:
    DOCS_REF: ${{ vars.DEPLOYED_SHA }}
```

On the first deployment the variable is empty: there are no docs yet, so they are generated.

### Failure cases

| Case                                                                                                                                                     | Result                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `ref` is not set                                                                                                                                         | The generation stops with an error      |
| Unknown option, or another method                                                                                                                        | The generation stops with an error      |
| URL in `schema`                                                                                                                                          | The generation stops with an error      |
| The package is not installed                                                                                                                             | The generation stops with an error      |
| `ref` cannot be read                                                                                                                                     | A warning, and the docs are regenerated |
| No schema file at `ref`, one that is [over the size limit](/docs/guides/schema-changelog#which-files-are-read), or one that is not SDL and changed since | A warning, and the docs are regenerated |

The warnings apply to runs without a record. The schema must be SDL files committed to the repository. For generated, code-first or remote schemas, use `@graphql-markdown/diff`.

## How core loads your module

- `module` is a bare package name or a path relative to the current working directory (for example `./lib/my-diff.mjs`). Relative paths must start with `./` or `../` (`../` is rejected in a GraphQL Config file), and resolve from the current working directory, not from the configuration file's folder. A path without that prefix is read as a package name. Which paths are accepted depends on where the setting is written: see [module paths](/docs/reference/settings#module-paths).
- The module is loaded lazily, on the first diff check, and once per module: later checks reuse the loaded module.
- The module must export a `checkSchemaChanges` function. `@graphql-markdown/diff` is loaded only when you name it here: the legacy strings `"SCHEMA-DIFF"` and `"SCHEMA-HASH"` do not load it. A module that cannot be loaded, or that does not export it, stops the generation with an error — there is no silent fallback.
- When the module exports `validateOptions`, core calls it once per (`module`, `method`, `options`) combination, before the first comparison, and again whenever that combination changes. Throw from it to reject an unsupported method or invalid options.
- Every export receives `(schema, dir, method, options?)`. `dir` is the [`tmpDir`](/docs/reference/settings#tmpdir) folder where the module keeps its reference, `method` is the configured method name, and `options` is your `diffMethod.options` merged with the core-level diff options. Core adds `schemaLocation`, the configured [`schema`](/docs/reference/settings#schema) value, and `isDefaultTmpDir: true` when `dir` is the default folder (see the note below). Because `method` and `options` from a GraphQL Config file merge into the options of a module set in the Docusaurus plugin options or in code, your module must validate `options` in `validateOptions` and treat them as untrusted input.

:::caution Configuration files are code-equivalent

`diffMethod.module` is loaded with `import()`, so a configuration file — including a plain-data `.graphqlrc.yml` — can execute the module it names (a repo-local `./x.js` or an installed package). Treat configuration files as code: only use ones you trust, and review changes to them like code changes.

:::

## The contract

Only `checkSchemaChanges` is required; core detects the optional exports at runtime. The types live in `@graphql-markdown/types` (`DiffModule`, `SchemaChange`, `DiffMethodConfig`).

| Export                                                 | Required | When core calls it                                      | Purpose                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------ | -------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkSchemaChanges(schema, dir, method, options?)`    | yes      | On every run                                            | Returns `true` when the schema changed and the documentation must be regenerated                                                                                                                                                                                                                         |
| `validateOptions(method, options?)`                    | no       | Once, before the first comparison of each configuration | Throw to reject an unsupported method or invalid options                                                                                                                                                                                                                                                 |
| `updateSchemaReference(schema, dir, method, options?)` | no       | After a successful generation                           | Refreshes the stored reference so the next run compares against the latest schema. Errors are logged as warnings and never fail the run                                                                                                                                                                  |
| `getSchemaChanges(schema, dir, method, options?)`      | no       | Before `checkSchemaChanges`                             | Returns the changes passed to [`afterCheckDiffHook`](/docs/reference/hooks) as `event.data.changes`. Return `undefined` when no list can be produced (for example on the first run). When it returns an array, core derives the boolean from it (non-empty means changed) and skips `checkSchemaChanges` |
| `compareSchemas(oldSchema, newSchema, options?)`       | no       | Never during generation                                 | Compares two arbitrary schemas. Meant for consumers such as a changelog generator, not for core                                                                                                                                                                                                          |

### Shape of a change

Changes are reported in the structural `SchemaChange` shape, independent of any diff implementation:

```ts
interface SchemaChange {
  type: string; // change classification, e.g. "FIELD_ADDED"
  message: string; // human-readable description
  path?: string; // affected entity, e.g. "Query.field"
  changePath?: SchemaChangePath; // structured location, optional
  category?: SchemaChangeCategory; // nature of the change, optional
  criticality: {
    level: "BREAKING" | "DANGEROUS" | "SAFE" | "UNKNOWN";
    reason?: string;
  };
}
```

`compareSchemas` must return an array. For a [snapshot changelog](/docs/guides/schema-changelog#snapshot-source-remote-schemas), `gqlmd changelog update` writes nothing unless every change has:

- `message`: a string.
- `criticality.level`: a string. A level not listed above is shown under "Other".
- `category`, when set: one of the values of the table below.
- `changePath`, when set: one of the forms of the table below, with all its names as non-empty strings.

Leave an optional field out, or set it to `undefined`. `null` is rejected for `category` and `changePath`.

Changes are saved as JSON: do not put circular references or `BigInt` values in them, as the command then fails. Functions are not saved, so a required field that holds one counts as missing.

### Change path and category

Set `changePath` and `category` to let the [changelog badges](/docs/guides/schema-changelog#show-new-and-updated-badges) find the entities a change affects. Both are optional: leave them unset for a change you cannot place, and no badge is shown for it.

| Field        | Values                                                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `changePath` | `{ kind: "type", type }`, `{ kind: "member", type, member }` (field, input field, enum value), `{ kind: "argument", type, member, argument }`, `{ kind: "directive", directive, argument? }`, `{ kind: "schema" }` |
| `category`   | `added`, `removed`, `changed`, `description` (description-only), `deprecation` (deprecation status or reason only)                                                                                                 |

`@graphql-markdown/diff` and `@graphql-markdown/diff-inspector` map every GraphQL Inspector change type this way: an added or removed member is reported as `added` or `removed` on the member itself, an applied `@deprecated` directive is `deprecation`, and any other applied directive, added or removed, is `changed` on its target (the target is marked Updated). The full table is in [`packages/diff/src/change-path.ts`](https://github.com/graphql-markdown/graphql-markdown/blob/main/packages/diff/src/change-path.ts). Unknown change types stay unset.

## Minimal implementation

The smallest useful module regenerates the documentation only when the schema changed, using a hash stored in `dir`:

```js title="lib/my-diff.mjs"
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { printSchema } from "graphql";

const HASH_FILE = ".my-schema-hash";

const hashSchema = (schema) =>
  createHash("sha256").update(printSchema(schema)).digest("hex");

const readReference = async (dir) => {
  try {
    return await readFile(join(dir, HASH_FILE), "utf8");
  } catch {
    return undefined; // no reference yet: first run
  }
};

// Required export: true when the documentation must be regenerated.
export const checkSchemaChanges = async (schema, dir) => {
  const previous = await readReference(dir);
  return previous === undefined || previous !== hashSchema(schema);
};

// Optional export: refresh the reference after a successful generation.
export const updateSchemaReference = async (schema, dir) => {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, HASH_FILE), hashSchema(schema));
};
```

Configure it in your configuration file:

```js title="docusaurus.config.js"
diffMethod: { module: "./lib/my-diff.mjs", method: "HASH" },
```

Without `updateSchemaReference` the stored reference is never refreshed: `checkSchemaChanges` keeps reporting a change and every run regenerates.

`updateSchemaReference` only runs after a generation. When a rule-filtered diff (`ignoreDescriptionChanges`, `ignoreDirectives`) filters out every change, core skips generation, so the reference is not updated and stays stale until another change lands.

## Full implementation

The same module with all five exports — option validation, change reporting for `afterCheckDiffHook`, and direct schema comparison:

```js title="lib/my-diff.mjs"
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { printSchema } from "graphql";

const HASH_FILE = ".my-schema-hash";
const METHODS = ["HASH"];

const hashSchema = (schema) =>
  createHash("sha256").update(printSchema(schema)).digest("hex");

const readReference = async (dir) => {
  try {
    return await readFile(join(dir, HASH_FILE), "utf8");
  } catch {
    return undefined;
  }
};

const describeChanges = () => [
  {
    type: "SCHEMA_CHANGED",
    message: "The schema hash changed.",
    criticality: { level: "DANGEROUS" },
  },
];

// Required: true when the documentation must be regenerated.
export const checkSchemaChanges = async (schema, dir, method) => {
  const previous = await readReference(dir);
  return previous === undefined || previous !== hashSchema(schema);
};

// Optional: called once before the first comparison; throw to reject.
export const validateOptions = (method, options) => {
  if (!METHODS.includes(method)) {
    throw new Error(
      `"my-diff" only supports the "HASH" method, got "${method}".`,
    );
  }
  if (options?.strict !== undefined && typeof options.strict !== "boolean") {
    throw new Error(`"my-diff" option "strict" must be a boolean.`);
  }
};

// Optional: refresh the stored reference after a successful generation.
export const updateSchemaReference = async (schema, dir) => {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, HASH_FILE), hashSchema(schema));
};

// Optional: report the changes to afterCheckDiffHook (event.data.changes).
export const getSchemaChanges = async (schema, dir) => {
  const previous = await readReference(dir);
  if (previous === undefined) {
    return undefined; // first run: nothing to compare against
  }
  return previous === hashSchema(schema) ? [] : describeChanges();
};

// Optional: compare two schemas directly. Core never calls this during
// generation; it is meant for consumers such as a changelog generator.
export const compareSchemas = async (oldSchema, newSchema) => {
  return hashSchema(oldSchema) === hashSchema(newSchema)
    ? []
    : describeChanges();
};
```

## Reusing the reference storage

`@graphql-markdown/diff` exports its reference storage helpers publicly, so a custom module can share its layout instead of inventing one: `ensureReferenceDir`, `printSchemaReference`, `getSchemaHash`, `SCHEMA_REF`, `SCHEMA_HASH_FILE` and `mapChangeToSchemaChange`. `@graphql-markdown/diff-inspector` reuses them, which is why switching from `@graphql-markdown/diff`'s `SCHEMA-DIFF` method to `@graphql-markdown/diff-inspector` keeps the stored reference and does not force a regeneration.

:::note Default `tmpDir` safety
When `options.isDefaultTmpDir` is `true`, `dir` is the default cache folder chosen by core. Check that it is a real folder (not a symbolic link), owned by the current user, and not writable by the group or by others before reading or writing there; treat a failed check as "schema changed" and touch nothing. `ensureSafeDir` from `@graphql-markdown/utils` implements these checks (`ensureReferenceDir` from `@graphql-markdown/diff` applies them to the schema reference files). `@graphql-markdown/utils` also exports `writeFileAtomically` to write reference files safely. A folder you set with [`tmpDir`](/docs/reference/settings#tmpdir) is used as is, without these checks. `ensureSafeDir` and `writeReferenceAtomically` from `@graphql-markdown/diff` remain as deprecated aliases.
:::
