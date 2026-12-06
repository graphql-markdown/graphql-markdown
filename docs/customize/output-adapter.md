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

By default every generated page is written to the local filesystem, under [`rootPath`](/docs/reference/settings#rootpath)/[`baseURL`](/docs/reference/settings#baseurl). The [`outputAdapter`](/docs/reference/settings#outputadapter) setting replaces that destination with one of your own — an object store, a headless CMS, a database, an in-memory map in a test — without forking the renderer.

This page shows two worked examples. For what the renderer expects from an adapter, see the [output adapter reference](/docs/reference/output-adapter). For the setting itself, see [`outputAdapter`](/docs/reference/settings#outputadapter) in the settings reference.

## An adapter for tests

The smallest useful adapter keeps pages in memory, which makes generated output straightforward to assert against:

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

Two things are worth knowing before you rely on an adapter in an automated pipeline.

### A failed hook does not fail the process

If a formatter's post-processing throws — an adapter rejecting the write of mdBook's `SUMMARY.md`, say — the error is logged and the run reports that the output is incomplete, but the process still exits `0`.

Handler errors are collected rather than raised, so one failing hook does not abort a generation that otherwise succeeded.

A pipeline that must not publish incomplete documentation should not treat a zero exit status as sufficient. Check the log for the incomplete-output line, or assert on what actually landed in the destination — for an object store, that the page count matches the number of types, and that any navigation file the preset needs is present.

### State is kept per adapter instance, not per run

Two pieces of bookkeeping live for as long as the adapter object does, rather than for the length of a run:

- DocFX records which directories it has already given an "Overview" entry, so the check runs once per directory rather than once per page.
- The first page that cannot be read back is reported once, so a write-only destination does not repeat the same error for every page.

Generating once per process — which is what the CLI and every framework plugin do — is unaffected.

Calling `generateDocFromSchema` repeatedly inside one process while passing the _same_ adapter object carries that state into the later runs. A second run over a directory cleared by [`force`](/docs/reference/settings#force) can leave its `toc.yml` without the "Overview" entry, and a destination that still cannot serve reads stays quiet after the first report.

Construct a new adapter object per run to avoid it. An adapter that holds an expensive client can keep the client in a shared scope and return a fresh wrapper object around it.

## Generation still runs under Node

`outputAdapter` changes where documentation is written, not what runs it. `@graphql-markdown/core` and its dependencies use Node built-ins, so generation happens under Node — in a build step or a CI job — and the adapter publishes the result to its destination.
