---
sidebar_position: 50
description: Send generated GraphQL documentation somewhere other than the local filesystem. Write a custom output adapter for an object store, a CMS, or an in-memory map.
keywords:
  - GraphQL-Markdown output adapter
  - custom output destination
  - object storage
  - headless CMS
  - filesystem
---

# Output adapter

By default every generated page is written to the local filesystem, under [`rootPath`](/docs/reference/settings#rootpath)/[`baseURL`](/docs/reference/settings#baseurl). The [`outputAdapter`](/docs/reference/settings#outputadapter) setting replaces that destination with one of your own, without forking the renderer. The destination can be an object store, a headless CMS, a database, or an in-memory map in a test.

This page shows two worked examples. For what the renderer expects from an adapter, see the [output adapter reference](/docs/reference/output-adapter). For the setting, see [`outputAdapter`](/docs/reference/settings#outputadapter) in the settings reference.

## An adapter for tests

The smallest useful adapter keeps pages in memory, so tests can assert against the generated output. This adapter stores each page in a `Map`:

```js
const pages = new Map();

export const memoryOutputAdapter = {
  writeFile: async (filePath, content) => {
    pages.set(filePath, content);
  },
  readFile: async (filePath) => pages.get(filePath),
  ensureDir: async (dirPath, options) => {
    if (options?.forceEmpty !== true) {
      return;
    }

    for (const filePath of pages.keys()) {
      if (filePath.startsWith(dirPath)) {
        pages.delete(filePath);
      }
    }
  },
};
```

This supports read-back, so every preset works against it.

An adapter can also provide an optional `removeFile(filePath)` that deletes a page it wrote earlier, resolving without error when nothing exists at that path. Watch mode uses it to delete the pages of removed types; without it, stale pages are reported, not deleted.

## A Cloudflare R2 adapter

[graphql-markdown/demo-astro-r2](https://github.com/graphql-markdown/demo-astro-r2) is a live example: it generates straight into an R2 bucket and builds an Astro/Starlight site that reads the pages back out at build time. It reaches the bucket through Wrangler's R2 binding rather than the S3 API, but the adapter contract is the same.

The example below publishes the generated pages to a [Cloudflare R2](https://developers.cloudflare.com/r2/) bucket instead of writing them to disk, using R2's S3-compatible API:

```js
const path = require("node:path");
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} = require("@aws-sdk/client-s3");

const rootPath = "./docs";
const baseURL = "schema";

const BUCKET = "docs";
const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

// Object keys, derived as described in "Paths are keys" above.
const toKey = (location) =>
  path
    .relative(path.resolve(rootPath), path.resolve(location))
    .split(path.sep)
    .join("/");

module.exports = {
  // ...
  rootPath,
  baseURL,
  outputAdapter: {
    writeFile: async (filePath, content) => {
      await r2.send(
        new PutObjectCommand({
          Bucket: BUCKET,
          Key: toKey(filePath),
          Body: content,
          ContentType: "text/markdown",
        }),
      );
    },
    // Required: the formatters that post-process their own output read each
    // page back. A missing object is "there is nothing here", not a failure.
    readFile: async (filePath) => {
      try {
        const object = await r2.send(
          new GetObjectCommand({ Bucket: BUCKET, Key: toKey(filePath) }),
        );
        return await object.Body.transformToString();
      } catch (error) {
        if (error.name === "NoSuchKey") {
          return undefined;
        }
        throw error;
      }
    },
    // R2 has no directories, so there is nothing to create. The work worth
    // doing is honouring `forceEmpty`: without it, pages for types deleted
    // from the schema would stay in the bucket forever.
    ensureDir: async (dirPath, options) => {
      if (options?.forceEmpty !== true) {
        return;
      }

      // S3 prefix matching is literal, not directory aware: without the
      // trailing delimiter, clearing `schema` would also delete `schema-v2/`.
      const dirKey = toKey(dirPath);
      const Prefix = dirKey === "" ? "" : `${dirKey}/`;
      let ContinuationToken;

      do {
        const listed = await r2.send(
          new ListObjectsV2Command({
            Bucket: BUCKET,
            Prefix,
            ContinuationToken,
          }),
        );

        if (listed.KeyCount) {
          await r2.send(
            new DeleteObjectsCommand({
              Bucket: BUCKET,
              Delete: {
                Objects: listed.Contents.map(({ Key }) => ({ Key })),
              },
            }),
          );
        }

        ContinuationToken = listed.IsTruncated
          ? listed.NextContinuationToken
          : undefined;
      } while (ContinuationToken);
    },
  },
};
```

## Limitations

Know these two limits before you rely on an adapter in an automated pipeline.

### A failed hook does not fail the process

If a formatter's post-processing throws, the error is logged and the run reports the output as incomplete. The process still exits `0`. An example is an adapter rejecting the write of mdBook's `SUMMARY.md`.

Handler errors are collected rather than raised, so one failing hook does not abort a generation that otherwise succeeded.

A pipeline that must not publish incomplete documentation cannot rely on a zero exit status. Check the log for the incomplete-output line, or assert on what landed in the destination. For an object store, check that the page count matches the number of types and that the navigation files the preset needs are present.

### State is kept per adapter instance, not per run

Some formatter bookkeeping lives as long as the adapter object, not as long as a run:

- DocFX records which directories it has already given an "Overview" entry in `toc.yml`, so the check runs once per directory rather than once per page.
- DocFX merges new entries into the `toc.yml` already at the destination. It only adds entries, so entries for deleted types stay (see below).

Generating once per process is unaffected. The CLI and every framework plugin work this way.

Calling `generateDocFromSchema` more than once in one process, such as in a watch script or in tests, carries that state into later runs when the _same_ adapter object is reused. A second run over a directory cleared by [`force`](/docs/reference/settings#force) can leave its `toc.yml` without the "Overview" entry.

To avoid this, construct a new adapter object per run. If the adapter holds an expensive client, keep the client in a shared scope and return a fresh wrapper around it.

With the default filesystem output, the built-in adapter is a single shared instance, so repeated runs in one process share this state. To give each run its own, pass a fresh copy of it: `outputAdapter: { ...fsOutputAdapter }` (from `@graphql-markdown/utils/fs`).

### Deleted types stay in merged navigation files

DocFX's `toc.yml` is merged with what is already on disk and is never pruned. When a type is removed from the schema, its entry stays in `toc.yml` unless you regenerate with [`force`](/docs/reference/settings#force), which empties the output first.

## Generation still runs under Node

`outputAdapter` changes where documentation is written, not what runs it. `@graphql-markdown/core` and its dependencies use Node built-ins, so generation runs under Node, in a build step or a CI job. The adapter then publishes the result to its destination.
